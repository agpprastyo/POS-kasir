import {
	type BackupInfo,
	type BackupKind,
	backupSettings,
	DEFAULT_BACKUP_SETTINGS,
} from "@pos-kasir/shared";
import { eq } from "drizzle-orm";
import { schema } from "../db";
import { encryptBackup } from "./backupCrypto";
import { createWorkspaceDbFor, DEFAULT_WORKSPACE_ID } from "./db";

export const BACKUP_KINDS: BackupKind[] = ["daily", "weekly", "monthly"];
const BATCH_SIZE = 500;
/** Ceiling on uncompressed SQL text per dump (Worker CPU/memory). Re-evaluate before raising: docs/backup-restore.md. */
export const MAX_DUMP_BYTES = 100 * 1024 * 1024;
/** Live credentials: schema only, no rows, in every dump. */
const SCHEMA_ONLY_TABLES = new Set(["session", "verification"]);

/** Dump passed `maxBytes`: logged with `reason: "too_large"` so the cause is clear in the activity log. */
export class BackupTooLargeError extends Error {}

export interface BackupEnv {
	DB: D1Database;
	R2: R2Bucket;
	BACKUP_PASSPHRASE?: string;
}

/** Tanggal UTC `YYYY-MM-DD` untuk sebuah run. */
export function backupDate(date: Date): string {
	return date.toISOString().slice(0, 10);
}

/**
 * Jenis yang dibuat untuk tanggal ini (UTC): selalu `daily`, `weekly` hari
 * Minggu, `monthly` tanggal 1. Minggu 1 yang jatuh Minggu = ketiganya.
 */
export function backupKindsForDate(date: Date): BackupKind[] {
	const kinds: BackupKind[] = ["daily"];
	if (date.getUTCDay() === 0) kinds.push("weekly");
	if (date.getUTCDate() === 1) kinds.push("monthly");
	return kinds;
}

export function backupKey(kind: BackupKind, date: string): string {
	return `backups/${kind}/${date}.sql.gz.enc`;
}

const KEY_RE =
	/^backups\/(daily|weekly|monthly)\/(\d{4}-\d{2}-\d{2})\.sql\.gz\.enc$/;

export function parseBackupKey(
	key: string,
): { kind: BackupKind; date: string } | null {
	const m = KEY_RE.exec(key);
	return m ? { kind: m[1] as BackupKind, date: m[2] as string } : null;
}

/**
 * Kunci yang kedaluwarsa: semua kecuali `keep` terbaru per daftar (tanggal
 * `YYYY-MM-DD` terurut leksikografis = kronologis). `keep <= 0` = tanpa prune.
 */
export function selectExpired(keys: string[], keep: number): string[] {
	if (keep <= 0) return [];
	return [...keys].sort().reverse().slice(keep);
}

function quoteIdent(name: string): string {
	return `"${name.replaceAll('"', '""')}"`;
}

/** Literal SQLite untuk satu nilai kolom D1. Teks/biner disalin apa adanya: nilai terenkripsi di `settings` tetap ciphertext di dump. */
export function sqlLiteral(value: unknown): string {
	if (value === null || value === undefined) return "NULL";
	if (typeof value === "boolean") return value ? "1" : "0";
	if (typeof value === "bigint") return value.toString();
	if (typeof value === "number") {
		if (!Number.isFinite(value)) throw new Error("non-finite number in D1 row");
		return String(value);
	}
	if (typeof value === "string")
		// One statement per line (D1 import/exec): newlines become char() concatenations, like `wrangler d1 export`.
		return `'${value
			.replaceAll("'", "''")
			.replaceAll("\r", "' || char(13) || '")
			.replaceAll("\n", "' || char(10) || '")}'`;
	if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
		const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
		const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
		return `X'${hex}'`;
	}
	throw new TypeError(`unsupported D1 column value: ${typeof value}`);
}

interface SchemaRow {
	type: string;
	name: string;
	sql: string;
}

/**
 * Dump seluruh D1 sebagai SQL, satu statement per baris: skema dulu (tabel,
 * index, trigger), lalu INSERT per tabel dengan keyset paging (`rowid > ?
 * ORDER BY rowid`, tanpa OFFSET) supaya memori dan CPU Worker tetap kecil.
 * Trigger ditulis setelah semua INSERT (agar tidak aktif saat data dimuat ulang).
 * `session` dan `verification` hanya skema (token aktif). `d1_migrations` ikut
 * dump supaya `wrangler d1 migrations apply` setelah restore tidak mengulang migrasi.
 * `PRAGMA defer_foreign_keys=true` menunda cek FK sampai akhir impor.
 * ponytail: bukan snapshot lintas tabel (D1 tak punya transaksi multi-query); tabel
 * `WITHOUT ROWID` ditolak. Untuk snapshot konsisten pakai D1 Time Travel.
 */
export async function* dumpDatabase(
	db: D1Database,
	batchSize = BATCH_SIZE,
): AsyncGenerator<string> {
	let version = "unknown";
	try {
		const last = await db
			.prepare("SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1")
			.first<{ name: string }>();
		if (last) version = last.name;
	} catch {
		// d1_migrations belum ada (DB tanpa migrasi wrangler): versi tak diketahui.
	}
	// D1 exec/import runs line by line and rejects `--` comment lines: the header is a one-line block comment before the PRAGMA.
	yield `/* LokaKas D1 backup; schema-version: ${version.replace(/[^\w.-]/g, "_")}; restore: docs/backup-restore.md */ PRAGMA defer_foreign_keys=true;\n`;

	const { results: objects } = await db
		.prepare(
			"SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf_%' ESCAPE '\\' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, rowid",
		)
		.all<SchemaRow>();
	const ddlLine = (row: SchemaRow) => {
		const ddl = row.sql.replace(/\s*\n\s*/g, " ");
		return `${row.name === "d1_migrations" ? ddl.replace(/^CREATE TABLE /i, "CREATE TABLE IF NOT EXISTS ") : ddl};\n`;
	};
	// Triggers go after the data: replaying INSERTs with triggers in place would fire them (e.g. the default-workspace membership sync) and clash with the dumped rows.
	for (const row of objects) if (row.type !== "trigger") yield ddlLine(row);

	// Urutan INSERT mengikuti FK (tabel dirujuk dulu).
	const deps = new Map<string, Set<string>>();
	for (const o of objects.filter((x) => x.type === "table")) {
		if (/\bWITHOUT\s+ROWID\b/i.test(o.sql))
			throw new Error(
				`table ${o.name} is WITHOUT ROWID: keyset paging unsupported`,
			);
		const refs = new Set(
			[...o.sql.matchAll(/REFERENCES\s+[`"[]?(\w+)/gi)].map(
				(m) => m[1] as string,
			),
		);
		refs.delete(o.name);
		deps.set(o.name, refs);
	}
	const ordered: string[] = [];
	const seen = new Set<string>();
	const visit = (t: string) => {
		if (seen.has(t)) return;
		seen.add(t);
		for (const dep of deps.get(t) ?? []) if (deps.has(dep)) visit(dep);
		ordered.push(t);
	};
	for (const t of deps.keys()) visit(t);

	for (const table of ordered) {
		if (SCHEMA_ONLY_TABLES.has(table)) {
			continue;
		}
		// Kolom dari baris pertama: D1 menolak PRAGMA table_info (SQLITE_AUTH).
		let cols: string[] | undefined;
		for (let last = 0; ; ) {
			const { results } = await db
				.prepare(
					`SELECT rowid AS _rid, * FROM ${quoteIdent(table)} WHERE rowid > ? ORDER BY rowid LIMIT ?`,
				)
				.bind(last, batchSize)
				.all<Record<string, unknown>>();
			if (results.length === 0) break;
			cols ??= Object.keys(results[0] as Record<string, unknown>).filter(
				(c) => c !== "_rid",
			);
			const colList = cols.map(quoteIdent).join(", ");
			yield `${results
				.map(
					(row) =>
						`INSERT INTO ${quoteIdent(table)} (${colList}) VALUES (${cols?.map((c) => sqlLiteral(row[c])).join(", ")});`,
				)
				.join("\n")}\n`;
			last = Number(
				(results[results.length - 1] as Record<string, unknown>)._rid,
			);
			if (results.length < batchSize) break;
		}
	}
	for (const row of objects) if (row.type === "trigger") yield ddlLine(row);
}

/** Dump -> gzip -> AES-GCM (`BACKUP_PASSPHRASE`, wajib) -> R2. Tanpa secret: gagal, tidak ada fallback plaintext. */
export async function createBackup(
	env: BackupEnv,
	kind: BackupKind,
	now = new Date(),
	maxBytes = MAX_DUMP_BYTES,
): Promise<BackupInfo> {
	if (!env.BACKUP_PASSPHRASE) {
		throw new Error("BACKUP_PASSPHRASE secret is not set; backup not written");
	}
	const date = backupDate(now);
	const key = backupKey(kind, date);
	const iter = dumpDatabase(env.DB)[Symbol.asyncIterator]();
	const encoder = new TextEncoder();
	let total = 0;
	let tooLarge: BackupTooLargeError | undefined;
	const source = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const next = await iter.next();
			if (next.done) return controller.close();
			const chunk = encoder.encode(next.value);
			total += chunk.byteLength;
			if (total > maxBytes) {
				tooLarge = new BackupTooLargeError(
					`backup dump exceeds ${maxBytes} bytes (limit MAX_DUMP_BYTES); aborted before upload, see docs/backup-restore.md`,
				);
				throw tooLarge;
			}
			controller.enqueue(chunk);
		},
	});
	// ponytail: gzip dimaterialisasi (hasil terkompresi kecil); streaming langsung ke put menyisakan pull menggantung. Upgrade ke chunked AES-GCM bila gz > ~50 MB.
	// The stream pipeline re-wraps errors, so rethrow the typed one captured in `pull`.
	const gz = await new Response(
		source.pipeThrough(new CompressionStream("gzip")),
	)
		.arrayBuffer()
		.catch((e: unknown) => {
			throw tooLarge ?? e;
		});
	const sealed = await encryptBackup(gz, env.BACKUP_PASSPHRASE);
	const obj = await env.R2.put(key, sealed, {
		httpMetadata: { contentType: "application/octet-stream" },
		customMetadata: { backupKind: kind, backupDate: date },
	});
	return {
		key,
		kind,
		date,
		size: obj.size,
		uploadedAt: obj.uploaded.toISOString(),
	};
}

/** Semua backup di R2, terbaru dulu. Kunci tak dikenal dilewati. */
export async function listBackups(
	r2: R2Bucket,
	kinds: BackupKind[] = BACKUP_KINDS,
): Promise<BackupInfo[]> {
	const out: BackupInfo[] = [];
	for (const kind of kinds) {
		let cursor: string | undefined;
		do {
			const page = await r2.list({
				prefix: `backups/${kind}/`,
				limit: 1000,
				cursor,
			});
			for (const obj of page.objects) {
				const parsed = parseBackupKey(obj.key);
				if (!parsed) continue;
				out.push({
					key: obj.key,
					kind: parsed.kind,
					date: parsed.date,
					size: obj.size,
					uploadedAt: obj.uploaded.toISOString(),
				});
			}
			cursor = page.truncated ? page.cursor : undefined;
		} while (cursor);
	}
	return out.sort(
		(a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind),
	);
}

/** Hapus backup `<kind>` melebihi retensi. Mengembalikan kunci yang dihapus. */
export async function pruneBackups(
	r2: R2Bucket,
	kind: BackupKind,
	keep: number,
): Promise<string[]> {
	if (keep <= 0) return [];
	const keys = (await listBackups(r2, [kind])).map((b) => b.key);
	const expired = selectExpired(keys, keep);
	if (expired.length > 0) await r2.delete(expired);
	return expired;
}

/** Retensi dari tabel `settings` key `backup`; baris kosong/rusak = default. */
export async function readBackupSettings(db: D1Database) {
	// ponytail: backups are instance-wide until per-workspace backup (#541), so retention is read from the `default` workspace.
	const [row] = await createWorkspaceDbFor(db, DEFAULT_WORKSPACE_ID)
		.select()
		.from(schema.settings)
		.where(eq(schema.settings.key, "backup"))
		.limit(1);
	if (!row) return { ...DEFAULT_BACKUP_SETTINGS };
	try {
		return backupSettings.parse(JSON.parse(row.value) as unknown);
	} catch {
		return { ...DEFAULT_BACKUP_SETTINGS };
	}
}

/** Backup manual (`POST /backups/run`): satu jenis + prune jenis itu. */
export async function runBackupNow(
	env: BackupEnv,
	kind: BackupKind = "daily",
	now = new Date(),
): Promise<BackupInfo> {
	const info = await createBackup(env, kind, now);
	const settings = await readBackupSettings(env.DB);
	await pruneBackups(env.R2, kind, settings[kind]);
	return info;
}

/** Pesan galat aman untuk log/activity: tanpa parameter bind Drizzle, maksimal 300 karakter. */
export function safeErrorMessage(err: unknown): string {
	const cause = err instanceof Error ? (err.cause ?? err) : err;
	return (cause instanceof Error ? cause.message : String(cause))
		.split("\nparams:")[0]
		?.slice(0, 300) as string;
}

/** Catat kegagalan backup ke activity log (`BACKUP`, userId null untuk cron). Tidak pernah melempar. */
export async function logBackupFailure(
	db: D1Database,
	kind: BackupKind,
	date: string,
	err: unknown,
): Promise<void> {
	try {
		await createWorkspaceDbFor(db, DEFAULT_WORKSPACE_ID)
			.insert(schema.activityLogs)
			.values({
				id: crypto.randomUUID(),
				userId: null,
				actionType: "CREATE",
				entityType: "BACKUP",
				entityId: backupKey(kind, date),
				details: JSON.stringify({
					status: "failed",
					...(err instanceof BackupTooLargeError && { reason: "too_large" }),
					kind,
					date,
					error: safeErrorMessage(err),
				}),
			});
	} catch (logErr) {
		console.error(
			JSON.stringify({
				event: "backup_failure_log_failed",
				message: safeErrorMessage(logErr),
			}),
		);
	}
}

/**
 * Jadwal cron: tiap jenis untuk tanggal `now` berdiri sendiri (satu gagal tidak
 * menghentikan yang lain). Kegagalan dicatat di activity log; hasilnya dikembalikan.
 */
export async function runScheduledBackups(
	env: BackupEnv,
	now = new Date(),
): Promise<{
	made: BackupInfo[];
	failed: { kind: BackupKind; error: unknown }[];
}> {
	const made: BackupInfo[] = [];
	const failed: { kind: BackupKind; error: unknown }[] = [];
	const date = backupDate(now);
	for (const kind of backupKindsForDate(now)) {
		try {
			const info = await createBackup(env, kind, now);
			made.push(info);
			const settings = await readBackupSettings(env.DB);
			await pruneBackups(env.R2, kind, settings[kind]);
		} catch (error) {
			failed.push({ kind, error });
			await logBackupFailure(env.DB, kind, date, error);
		}
	}
	return { made, failed };
}

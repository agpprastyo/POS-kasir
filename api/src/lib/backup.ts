import {
	type BackupInfo,
	type BackupKind,
	backupSettings,
	DEFAULT_BACKUP_SETTINGS,
} from "@pos-kasir/shared";
import { eq } from "drizzle-orm";
import { createDb, schema } from "../db";

export const BACKUP_KINDS: BackupKind[] = ["daily", "weekly", "monthly"];
const BATCH_SIZE = 500;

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
	return `backups/${kind}/${date}.sql.gz`;
}

const KEY_RE =
	/^backups\/(daily|weekly|monthly)\/(\d{4}-\d{2}-\d{2})\.sql\.gz$/;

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
	if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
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
 * Dump seluruh D1 sebagai SQL: skema dulu (tabel, index, trigger), lalu INSERT
 * per tabel dalam batch `LIMIT/OFFSET` supaya memori Worker tetap kecil.
 * `PRAGMA foreign_keys=OFF` di awal supaya urutan INSERT bebas saat restore.
 */
export async function* dumpDatabase(
	db: D1Database,
	batchSize = BATCH_SIZE,
): AsyncGenerator<string> {
	yield "-- LokaKas D1 backup. Restore manual: docs/backup-restore.md\n";
	yield "PRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\n";

	const { results: objects } = await db
		.prepare(
			"SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf_%' ESCAPE '\\' AND name <> 'd1_migrations' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, rowid",
		)
		.all<SchemaRow>();
	for (const row of objects) yield `${row.sql};\n`;

	// Urutan INSERT mengikuti FK (tabel dirujuk dulu) agar restore jalan walau
	// executor mengabaikan PRAGMA foreign_keys=OFF.
	const deps = new Map<string, Set<string>>();
	for (const o of objects.filter((x) => x.type === "table")) {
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
		// Kolom dari baris pertama: D1 menolak PRAGMA table_info (SQLITE_AUTH).
		// Tabel kosong tidak menghasilkan INSERT, jadi daftar kolom tak diperlukan.
		let cols: string[] | undefined;
		yield `-- ${table}\n`;
		for (let offset = 0; ; offset += batchSize) {
			const { results } = await db
				.prepare(`SELECT * FROM ${quoteIdent(table)} LIMIT ? OFFSET ?`)
				.bind(batchSize, offset)
				.all<Record<string, unknown>>();
			if (results.length === 0) break;
			cols ??= Object.keys(results[0] as Record<string, unknown>);
			const colList = cols.map(quoteIdent).join(", ");
			yield `${results
				.map(
					(row) =>
						`INSERT INTO ${quoteIdent(table)} (${colList}) VALUES (${cols?.map((c) => sqlLiteral(row[c])).join(", ")});`,
				)
				.join("\n")}\n`;
			if (results.length < batchSize) break;
		}
	}
	yield "COMMIT;\nPRAGMA foreign_keys=ON;\n";
}

/** Tulis satu file `.sql.gz` ke R2 lewat stream (dump -> gzip -> put). */
export async function createBackup(
	db: D1Database,
	r2: R2Bucket,
	kind: BackupKind,
	now = new Date(),
): Promise<BackupInfo> {
	const date = backupDate(now);
	const key = backupKey(kind, date);
	const iter = dumpDatabase(db)[Symbol.asyncIterator]();
	const encoder = new TextEncoder();
	const source = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const next = await iter.next();
			if (next.done) controller.close();
			else controller.enqueue(encoder.encode(next.value));
		},
	});
	// ponytail: gzip dimaterialisasi dulu (dump POS berukuran MB); streaming langsung ke put menyisakan pull menggantung. Upgrade ke TransformStream bila dump membesar.
	const gz = await new Response(
		source.pipeThrough(new CompressionStream("gzip")),
	).arrayBuffer();
	const obj = await r2.put(key, gz, {
		httpMetadata: { contentType: "application/gzip" },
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
export async function listBackups(r2: R2Bucket): Promise<BackupInfo[]> {
	const out: BackupInfo[] = [];
	for (const kind of BACKUP_KINDS) {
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
	const keys = (await listBackups(r2))
		.filter((b) => b.kind === kind)
		.map((b) => b.key);
	const expired = selectExpired(keys, keep);
	if (expired.length > 0) await r2.delete(expired);
	return expired;
}

/** Retensi dari tabel `settings` key `backup`; baris kosong/rusak = default. */
export async function readBackupSettings(db: D1Database) {
	const [row] = await createDb(db)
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
	db: D1Database,
	r2: R2Bucket,
	kind: BackupKind = "daily",
	now = new Date(),
): Promise<BackupInfo> {
	const info = await createBackup(db, r2, kind, now);
	const settings = await readBackupSettings(db);
	await pruneBackups(r2, kind, settings[kind]);
	return info;
}

/** Jadwal cron: semua jenis untuk tanggal `now`, masing-masing + prune. */
export async function runScheduledBackups(
	db: D1Database,
	r2: R2Bucket,
	now = new Date(),
): Promise<BackupInfo[]> {
	const settings = await readBackupSettings(db);
	const out: BackupInfo[] = [];
	for (const kind of backupKindsForDate(now)) {
		const info = await createBackup(db, r2, kind, now);
		await pruneBackups(r2, kind, settings[kind]);
		out.push(info);
	}
	return out;
}

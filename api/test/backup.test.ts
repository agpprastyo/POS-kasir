/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { handleScheduled } from "../src/cron";
import {
	type BackupEnv,
	BackupTooLargeError,
	backupDate,
	backupKey,
	backupKindsForDate,
	createBackup,
	dumpDatabase,
	listBackups,
	logBackupFailure,
	parseBackupKey,
	pruneBackups,
	readBackupSettings,
	runScheduledBackups,
	selectExpired,
	sqlLiteral,
} from "../src/lib/backup";
import { decryptBackup, encryptBackup } from "../src/lib/backupCrypto";
import { backupRoutes } from "../src/routes/backups";
import { miscRoutes } from "../src/routes/misc";
import { seedAndSignIn, seedProduct, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const PASS = "correct horse battery staple";
const bkEnv = (over: Partial<BackupEnv> = {}): BackupEnv => ({
	DB: db(),
	R2: fakeR2 as unknown as R2Bucket,
	BACKUP_PASSPHRASE: PASS,
	...over,
});
const API = "http://localhost:8787/api/v1";

// Fake R2: real R2 under SELF breaks vitest-pool-workers isolated storage (see assets.test.ts).
class FakeR2 {
	store = new Map<string, { bytes: Uint8Array; uploaded: Date }>();
	async put(key: string, value: unknown) {
		const bytes =
			typeof value === "string"
				? new TextEncoder().encode(value)
				: value instanceof ArrayBuffer
					? new Uint8Array(value)
					: new Uint8Array(
							await new Response(value as ReadableStream).arrayBuffer(),
						);
		const uploaded = new Date();
		this.store.set(key, { bytes, uploaded });
		return { size: bytes.byteLength, uploaded };
	}
	async get(key: string) {
		const found = this.store.get(key);
		if (!found) return null;
		return {
			body: new Blob([found.bytes.buffer as ArrayBuffer]).stream(),
			size: found.bytes.byteLength,
			uploaded: found.uploaded,
		};
	}
	async list({ prefix = "" }: { prefix?: string }) {
		const objects = [...this.store.entries()]
			.filter(([k]) => k.startsWith(prefix))
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([key, v]) => ({
				key,
				size: v.bytes.byteLength,
				uploaded: v.uploaded,
			}));
		return { objects, truncated: false, cursor: "" };
	}
	async delete(keys: string | string[]) {
		for (const k of Array.isArray(keys) ? keys : [keys]) this.store.delete(k);
	}
}
const fakeR2 = new FakeR2();
const r2 = () => fakeR2 as unknown as R2Bucket;
const routeEnv = () =>
	({
		...(env as unknown as Record<string, unknown>),
		R2: fakeR2,
		BACKUP_PASSPHRASE: PASS,
	}) as unknown as Env;
const pending: Promise<unknown>[] = [];
const fakeCtx = {
	waitUntil: (p: Promise<unknown>) => void pending.push(p),
	passThroughOnException: () => {},
} as unknown as ExecutionContext;

async function gunzip(obj: R2ObjectBody, pass = PASS): Promise<string> {
	const sealed = new Uint8Array(await new Response(obj.body).arrayBuffer());
	const gz = await decryptBackup(sealed, pass);
	const stream = new Blob([gz.buffer as ArrayBuffer])
		.stream()
		.pipeThrough(new DecompressionStream("gzip"));
	return await new Response(stream).text();
}

async function tableCounts(): Promise<Record<string, number>> {
	const { results } = await db()
		.prepare(
			"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf_%' ESCAPE '\\' ORDER BY name",
		)
		.all<{ name: string }>();
	const out: Record<string, number> = {};
	for (const { name } of results) {
		const row = await db()
			.prepare(`SELECT COUNT(*) AS n FROM "${name}"`)
			.first<{ n: number }>();
		out[name] = row?.n ?? 0;
	}
	return out;
}

describe("backup schedule and retention (pure)", () => {
	it("selects kinds per UTC date: daily always, weekly Sunday, monthly on the 1st", () => {
		expect(backupKindsForDate(new Date("2026-06-17T03:00:00Z"))).toEqual([
			"daily",
		]); // Wednesday
		expect(backupKindsForDate(new Date("2026-01-04T03:00:00Z"))).toEqual([
			"daily",
			"weekly",
		]); // Sunday
		expect(backupKindsForDate(new Date("2026-06-01T03:00:00Z"))).toEqual([
			"daily",
			"monthly",
		]); // 1st, Monday
		expect(backupKindsForDate(new Date("2026-02-01T03:00:00Z"))).toEqual([
			"daily",
			"weekly",
			"monthly",
		]); // 1st and Sunday
		expect(backupDate(new Date("2026-02-01T03:00:00Z"))).toBe("2026-02-01");
		expect(backupKey("weekly", "2026-02-01")).toBe(
			"backups/weekly/2026-02-01.sql.gz.enc",
		);
	});

	it("parses only well-formed backup keys", () => {
		expect(parseBackupKey("backups/monthly/2026-01-01.sql.gz.enc")).toEqual({
			kind: "monthly",
			date: "2026-01-01",
		});
		for (const bad of [
			"backups/hourly/2026-01-01.sql.gz.enc",
			"backups/daily/2026-1-1.sql.gz.enc",
			"backups/daily/2026-01-01.sql",
			"assets/daily/2026-01-01.sql.gz.enc",
			"backups/daily/../2026-01-01.sql.gz.enc",
		])
			expect(parseBackupKey(bad)).toBeNull();
	});

	it("keeps the newest `keep` and expires the rest; keep 0 expires nothing", () => {
		const keys = [
			"backups/daily/2026-01-03.sql.gz.enc",
			"backups/daily/2026-01-01.sql.gz.enc",
			"backups/daily/2026-01-05.sql.gz.enc",
			"backups/daily/2026-01-02.sql.gz.enc",
			"backups/daily/2026-01-04.sql.gz.enc",
		];
		expect(selectExpired(keys, 2)).toEqual([
			"backups/daily/2026-01-03.sql.gz.enc",
			"backups/daily/2026-01-02.sql.gz.enc",
			"backups/daily/2026-01-01.sql.gz.enc",
		]);
		expect(selectExpired(keys, 0)).toEqual([]);
		expect(selectExpired(keys, 99)).toEqual([]);
	});
});

describe("backup encryption", () => {
	const plain = new TextEncoder().encode(
		"INSERT INTO t VALUES ('secret-row');",
	);

	// PNTC: BKP-P07
	it("BKP-P07 roundtrip: AES-256-GCM, fresh salt+IV per file, framed header", async () => {
		const a = await encryptBackup(plain, PASS);
		const b = await encryptBackup(plain, PASS);
		expect(new TextDecoder().decode(a.subarray(0, 4))).toBe("LKB1");
		expect(
			new DataView(a.buffer).getUint32(4) * (a[8] as number),
		).toBeGreaterThanOrEqual(600_000);
		expect(a.subarray(9, 37)).not.toEqual(b.subarray(9, 37)); // salt + iv
		expect(new TextDecoder().decode(a)).not.toContain("secret-row");
		expect(await decryptBackup(a, PASS)).toEqual(plain);
	});

	// PNTC: BKP-N05
	it("BKP-N05 wrong passphrase, tampered header, tampered body and non-backup input fail", async () => {
		const a = await encryptBackup(plain, PASS);
		await expect(decryptBackup(a, "another long passphrase!")).rejects.toThrow(
			/wrong passphrase/,
		);
		const hdr = a.slice();
		hdr[8] = (hdr[8] as number) - 1;
		await expect(decryptBackup(hdr, PASS)).rejects.toThrow(/Decryption failed/);
		const body = a.slice();
		body[body.length - 1] = (body[body.length - 1] as number) ^ 1;
		await expect(decryptBackup(body, PASS)).rejects.toThrow(
			/Decryption failed/,
		);
		await expect(decryptBackup(plain, PASS)).rejects.toThrow(/bad header/);
	});

	it("BKP-N02 encrypt refuses a missing or short passphrase without echoing it", async () => {
		await expect(encryptBackup(plain, undefined)).rejects.toThrow(
			/BACKUP_PASSPHRASE/,
		);
		const err = await encryptBackup(plain, "tiny").catch((e: Error) => e);
		expect((err as Error).message).not.toContain("tiny");
	});
});

describe("scheduled D1 backup to R2", () => {
	let admin = "";
	let mgr = "";
	let cashier = "";
	const send = (method: string, path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}${path}`, {
			method,
			headers: {
				Cookie: cookie,
				"Content-Type": "application/json",
				Origin: "http://localhost:5173",
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const data = async (res: Response) =>
		((await res.json()) as { data: never }).data;

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("adm-bk", "admin");
		mgr = await seedAndSignIn("mgr-bk", "manager");
		cashier = await seedAndSignIn("csh-bk", "cashier");
		await seedProduct("bk-prod", {
			name: 'O\'Brien "Special"',
			price: 15000,
			costPrice: 5000,
			stock: 3,
		});
		await db()
			.prepare("INSERT INTO settings (key, value) VALUES ('midtrans', ?)")
			.bind(JSON.stringify({ serverKeyEnc: "aesgcm:v1:ciphertext-only" }))
			.run();
	});

	// PNTC: BKP-P01
	it("BKP-P01 dump contains every table, escapes quotes, keeps settings ciphertext, records schema version", async () => {
		const info = await createBackup(
			bkEnv(),
			"daily",
			new Date("2026-06-17T03:00:00Z"),
		);
		expect(info).toMatchObject({
			key: "backups/daily/2026-06-17.sql.gz.enc",
			kind: "daily",
			date: "2026-06-17",
		});
		expect(info.size).toBeGreaterThan(0);
		const obj = await r2().get(info.key);
		expect(obj).toBeTruthy();
		const sql = await gunzip(obj as R2ObjectBody);
		const { results } = await db()
			.prepare(
				"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf_%' ESCAPE '\\' ORDER BY name",
			)
			.all<{ name: string }>();
		for (const { name } of results) {
			expect(sql, name).toMatch(
				new RegExp(`CREATE TABLE (IF NOT EXISTS )?[\`"]?${name}[\`"]?[ (]`),
			);
		}
		expect(sql).toContain('INSERT INTO "products"');
		expect(sql).toContain('INSERT INTO "settings"');
		expect(sql).toContain('INSERT INTO "user"');
		expect(sql).toContain("O''Brien");
		expect(sql).toContain("aesgcm:v1:ciphertext-only");
		expect(sql).toMatch(
			/^\/\* LokaKas D1 backup; schema-version: \d{4}_\w+\.sql; .*\*\/ PRAGMA defer_foreign_keys=true;$/m,
		);
		expect(sql).not.toMatch(/^(BEGIN|COMMIT)/m);
		expect(sql).toContain('INSERT INTO "d1_migrations"');
	});

	// PNTC: BKP-P02
	it("BKP-P02 session and verification keep their schema but no rows", async () => {
		const now = Date.now();
		await db()
			.prepare(
				"INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES ('s-live', ?, 'LIVE-BEARER-TOKEN', ?, ?, 'adm-bk')",
			)
			.bind(now + 1e6, now, now)
			.run();
		await db()
			.prepare(
				"INSERT INTO verification (id, identifier, value, expires_at) VALUES ('v1', 'x@example.com', 'VERIFY-SECRET', ?)",
			)
			.bind(now + 1e6)
			.run();
		const info = await createBackup(
			bkEnv(),
			"daily",
			new Date("2026-06-19T03:00:00Z"),
		);
		const sql = await gunzip((await r2().get(info.key)) as R2ObjectBody);
		expect(sql).toContain("CREATE TABLE `session`");
		expect(sql).toContain("CREATE TABLE `verification`");
		expect(sql).not.toContain('INSERT INTO "session"');
		expect(sql).not.toContain('INSERT INTO "verification"');
		expect(sql).not.toContain("LIVE-BEARER-TOKEN");
		expect(sql).not.toContain("VERIFY-SECRET");
		await r2().delete([info.key]);
	});

	// PNTC: BKP-P03
	it("BKP-P03 keyset paging with a tiny batch emits each row once, in order, incl. empty tables", async () => {
		for (let i = 1; i <= 5; i++)
			await seedProduct(`page-${i}`, {
				name: `multi\nline ${i}`,
				price: 1,
				costPrice: 1,
				stock: 1,
			});
		let sql = "";
		for await (const chunk of dumpDatabase(db(), 2)) sql += chunk;
		const inserts = sql
			.split("\n")
			.filter((l) => l.startsWith('INSERT INTO "products"'));
		const n = (
			(await db()
				.prepare("SELECT COUNT(*) AS n FROM products")
				.first<{ n: number }>()) as { n: number }
		).n;
		expect(inserts).toHaveLength(n);
		expect(new Set(inserts).size).toBe(n);
		const ids = inserts
			.map((l) => /VALUES \('([^']+)'/.exec(l)?.[1])
			.filter((i) => i?.startsWith("page-"));
		expect(ids).toEqual(["page-1", "page-2", "page-3", "page-4", "page-5"]);
		expect(sql).not.toContain('INSERT INTO "order_items"'); // empty table: no rows, no error
		expect(sql).not.toMatch(/OFFSET/i);
		expect(sql).toContain("' || char(10) || '");
		await db().prepare("DELETE FROM products WHERE id LIKE 'page-%'").run();
	});

	// PNTC: BKP-N01
	it("BKP-N01 sqlLiteral keeps every statement on one line", () => {
		expect(sqlLiteral("a\nb\r'c")).toBe(
			"'a' || char(10) || 'b' || char(13) || '''c'",
		);
	});

	// PNTC: BKP-P04
	it("BKP-P04 restores the file as documented (no BEGIN/COMMIT edits) with identical row counts", async () => {
		const before = await tableCounts();
		const info = await createBackup(
			bkEnv(),
			"daily",
			new Date("2026-06-18T03:00:00Z"),
		);
		const sql = await gunzip((await r2().get(info.key)) as R2ObjectBody);
		// session/verification rows are excluded by design.
		const expected = { ...before, session: 0, verification: 0 };
		for (const name of Object.keys(before))
			await db().prepare(`DROP TABLE "${name}"`).run();
		// Same input as `wrangler d1 execute --file`: the whole file, untouched.
		await db().exec(sql);
		expect(await tableCounts()).toEqual(expected);
		const prod = await db()
			.prepare("SELECT name FROM products WHERE id = 'bk-prod'")
			.first<{ name: string }>();
		expect(prod?.name).toBe('O\'Brien "Special"');
		const mig = await db()
			.prepare("SELECT COUNT(*) AS n FROM d1_migrations")
			.first<{ n: number }>();
		expect(mig?.n).toBeGreaterThan(0);
	});

	it("retention reads defaults, honors settings, and prune deletes only expired R2 objects", async () => {
		expect(await readBackupSettings(db())).toEqual({
			daily: 7,
			weekly: 4,
			monthly: 12,
		});
		for (let d = 1; d <= 5; d++)
			await r2().put(`backups/daily/2026-03-0${d}.sql.gz.enc`, "x");
		await r2().put("backups/weekly/2026-03-01.sql.gz.enc", "x");
		await r2().put("backups/monthly/2026-03-01.sql.gz.enc", "x");
		const deleted = await pruneBackups(r2(), "daily", 2);
		expect(deleted).toHaveLength(5);
		expect(await pruneBackups(r2(), "weekly", 1)).toEqual([]);
		expect(fakeR2.store.has("backups/weekly/2026-03-01.sql.gz.enc")).toBe(true);
		expect(fakeR2.store.has("backups/monthly/2026-03-01.sql.gz.enc")).toBe(
			true,
		);
		fakeR2.store.delete("backups/weekly/2026-03-01.sql.gz.enc");
		fakeR2.store.delete("backups/monthly/2026-03-01.sql.gz.enc");
		const left = (await listBackups(r2()))
			.filter((b) => b.kind === "daily")
			.map((b) => b.date)
			.sort();
		expect(left).toEqual(["2026-06-17", "2026-06-18"]);
		expect(await pruneBackups(r2(), "daily", 0)).toEqual([]);
	});

	it("scheduled run on Sunday the 1st writes all three kinds", async () => {
		const { made, failed } = await runScheduledBackups(
			bkEnv(),
			new Date("2026-02-01T03:00:00Z"),
		);
		expect(failed).toEqual([]);
		expect(made.map((b) => b.kind)).toEqual(["daily", "weekly", "monthly"]);
		for (const b of made) expect(await r2().get(b.key)).toBeTruthy();
	});

	// PNTC: BKP-N02
	it("BKP-N02 missing BACKUP_PASSPHRASE fails closed: nothing written", async () => {
		const before = fakeR2.store.size;
		for (const pass of [undefined, "short"])
			await expect(
				createBackup(
					bkEnv({ BACKUP_PASSPHRASE: pass }),
					"daily",
					new Date("2026-07-01T03:00:00Z"),
				),
			).rejects.toThrow(/BACKUP_PASSPHRASE/);
		expect(fakeR2.store.size).toBe(before);
	});

	// PNTC: BKP-N03
	it("BKP-N03 one failing kind does not stop the others; failure is logged to activity_logs", async () => {
		const flaky = new FakeR2();
		const put = flaky.put.bind(flaky);
		flaky.put = async (key: string, value: unknown) => {
			if (key.startsWith("backups/daily/")) throw new Error("R2 boom");
			return put(key, value);
		};
		const { made, failed } = await runScheduledBackups(
			bkEnv({ R2: flaky as unknown as R2Bucket }),
			new Date("2026-03-01T03:00:00Z"),
		); // Sunday the 1st
		expect(made.map((b) => b.kind)).toEqual(["weekly", "monthly"]);
		expect(failed.map((f) => f.kind)).toEqual(["daily"]);
		const row = await db()
			.prepare(
				"SELECT user_id, action_type, details FROM activity_logs WHERE entity_type = 'BACKUP' AND entity_id = 'backups/daily/2026-03-01.sql.gz.enc'",
			)
			.first<{
				user_id: string | null;
				action_type: string;
				details: string;
			}>();
		expect(row?.user_id).toBeNull();
		expect(row?.action_type).toBe("CREATE");
		expect(JSON.parse(row?.details ?? "{}")).toMatchObject({
			status: "failed",
			kind: "daily",
			error: "R2 boom",
		});
	});

	// PNTC: BKP-N04
	it("BKP-N04 cron still backs up when another step throws, then rethrows so the run shows failed", async () => {
		const brokenDb = new Proxy(db(), {
			get(target, prop) {
				if (prop === "prepare")
					return (q: string) => {
						if (q.startsWith("DELETE FROM idempotency_keys"))
							throw new Error("cleanup boom");
						return target.prepare(q);
					};
				const v = Reflect.get(target, prop) as unknown;
				return typeof v === "function" ? v.bind(target) : v;
			},
		});
		await expect(
			handleScheduled(
				{
					scheduledTime: new Date().setUTCHours(19, 0, 0, 0),
				} as ScheduledController,
				{
					...(env as unknown as Env),
					DB: brokenDb,
					R2: fakeR2,
					BACKUP_PASSPHRASE: PASS,
				} as unknown as Env,
				{} as ExecutionContext,
			),
		).rejects.toThrow(/cleanup boom/);
		expect(
			fakeR2.store.has(`backups/daily/${backupDate(new Date())}.sql.gz.enc`),
		).toBe(true);
	});

	// PNTC: BKP-N09
	it("BKP-N09 dump over the size ceiling aborts before upload and logs reason too_large", async () => {
		const before = fakeR2.store.size;
		const err = await createBackup(
			bkEnv(),
			"daily",
			new Date("2026-08-01T03:00:00Z"),
			64,
		).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(BackupTooLargeError);
		expect(fakeR2.store.size).toBe(before);
		await logBackupFailure(db(), "daily", "2026-08-01", err);
		const row = await db()
			.prepare(
				"SELECT details FROM activity_logs WHERE entity_id = 'backups/daily/2026-08-01.sql.gz.enc'",
			)
			.first<{ details: string }>();
		expect(JSON.parse(row?.details ?? "{}")).toMatchObject({
			status: "failed",
			reason: "too_large",
		});
	});

	// PNTC: BKP-N10
	it("BKP-N10 backup routes and backup settings are for the default workspace only: an admin of another workspace gets 403 INSTANCE_ONLY", async () => {
		await db()
			.prepare(
				"INSERT OR IGNORE INTO workspaces (id, name, slug) VALUES ('ws-bk2', 'Backup B2', 'bk2')",
			)
			.run();
		await db()
			.prepare(
				"INSERT OR IGNORE INTO roles (id, workspace_id, name, permissions, is_system) VALUES ('role-bk2-admin', 'ws-bk2', 'bk2-admin', '[\"settings.manage\"]', 0)",
			)
			.run();
		await seedAndSignIn("bk2-only", "cashier");
		await seedAndSignIn("bk2-both", "admin");
		await db()
			.prepare("DELETE FROM workspace_members WHERE user_id = 'bk2-only'")
			.run();
		await db()
			.prepare(
				"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('ws-bk2', 'bk2-only', 'role-bk2-admin'), ('ws-bk2', 'bk2-both', 'role-bk2-admin')",
			)
			.run();
		const only = await signInCookie("bk2-only@example.com");
		const both = await signInCookie("bk2-both@example.com");
		fakeR2.store.set("backups/daily/2026-06-18.sql.gz.enc", {
			bytes: new Uint8Array([1, 2, 3]),
			uploaded: new Date(),
		} as never);
		const before = fakeR2.store.size;
		const hit = (
			method: string,
			path: string,
			cookie: string,
			headers: Record<string, string> = {},
		) =>
			backupRoutes.request(
				path,
				{
					method,
					headers: {
						Cookie: cookie,
						"Content-Type": "application/json",
						Origin: "http://localhost:5173",
						...headers,
					},
					body: method === "POST" ? "{}" : undefined,
				},
				routeEnv(),
				fakeCtx,
			);
		const setting = (cookie: string, headers: Record<string, string> = {}) =>
			SELF.fetch("http://localhost:8787/api/v1/settings/backup", {
				method: "PUT",
				headers: {
					Cookie: cookie,
					"Content-Type": "application/json",
					Origin: "http://localhost:5173",
					...headers,
				},
				body: JSON.stringify({ daily: 1, weekly: 1, monthly: 1 }),
			});
		const denied = async (res: Response) => {
			expect(res.status).toBe(403);
			expect(
				((await res.json()) as { details?: { code?: string } }).details?.code,
			).toBe("INSTANCE_ONLY");
		};
		const ws2 = { "X-Workspace-Id": "ws-bk2" };
		for (const [cookie, h] of [
			[only, {}],
			[both, ws2],
		] as const) {
			await denied(await hit("GET", "/", cookie, h));
			await denied(await hit("POST", "/run", cookie, h));
			await denied(await hit("GET", "/daily/2026-06-18/download", cookie, h));
			await denied(await setting(cookie, h));
			await denied(
				await SELF.fetch("http://localhost:8787/api/v1/settings/backup", {
					headers: { Cookie: cookie, ...h },
				}),
			);
		}
		expect(fakeR2.store.size).toBe(before);
		expect(await readBackupSettings(db())).toEqual({
			daily: 7,
			weekly: 4,
			monthly: 12,
		});
		// the instance admin still works, with and without the explicit header
		expect((await hit("GET", "/", admin)).status).toBe(200);
		expect(
			(await hit("GET", "/", both, { "X-Workspace-Id": "default" })).status,
		).toBe(200);
		expect((await setting(admin)).status).toBe(200);
		await db()
			.prepare(
				"DELETE FROM settings WHERE workspace_id = 'default' AND key = 'backup'",
			)
			.run();
		// the asset route never serves a backup key, in any workspace namespace
		for (const k of [
			"backups/daily/2026-06-18.sql.gz.enc",
			"workspaces/ws-bk2/backups/daily/2026-06-18.sql.gz.enc",
		])
			expect(
				(await miscRoutes.request(`/api/v1/assets/${k}`, {}, routeEnv()))
					.status,
			).toBe(404);
	});

	// PNTC: BKP-P11
	it("BKP-P11 backup stays instance-wide: retention comes from `default` and the failure log lands in `default`, whatever other workspaces hold", async () => {
		await db()
			.prepare(
				"INSERT OR IGNORE INTO workspaces (id, name, slug) VALUES ('ws-bk', 'Backup B', 'bk')",
			)
			.run();
		await db()
			.prepare(
				"INSERT OR REPLACE INTO settings (workspace_id, key, value) VALUES ('ws-bk', 'backup', '{\"daily\":1,\"weekly\":1,\"monthly\":1}')",
			)
			.run();
		expect(await readBackupSettings(db())).toEqual({
			daily: 7,
			weekly: 4,
			monthly: 12,
		});
		await logBackupFailure(db(), "daily", "2026-09-09", new Error("boom"));
		const row = await db()
			.prepare(
				"SELECT workspace_id FROM activity_logs WHERE entity_id = 'backups/daily/2026-09-09.sql.gz.enc'",
			)
			.first<{ workspace_id: string }>();
		expect(row?.workspace_id).toBe("default");
	});

	it("BKP-P05 HTTP: admin lists, runs, and downloads; manager/cashier are forbidden; bad input rejected", async () => {
		// Route langsung + fake R2 (SELF + R2 asli merusak isolated storage).
		const req = (
			method: string,
			path: string,
			cookie: string,
			body?: unknown,
		) =>
			backupRoutes.request(
				path,
				{
					method,
					headers: {
						Cookie: cookie,
						"Content-Type": "application/json",
						Origin: "http://localhost:5173",
					},
					body: body === undefined ? undefined : JSON.stringify(body),
				},
				routeEnv(),
				fakeCtx,
			);
		expect(
			(await backupRoutes.request("/", {}, routeEnv(), fakeCtx)).status,
		).toBe(401);
		expect((await req("GET", "/", mgr)).status).toBe(403);
		expect((await req("GET", "/", cashier)).status).toBe(403);

		const listed = await data(await req("GET", "/", admin));
		expect(Array.isArray(listed)).toBe(true);
		expect(listed).toContainEqual(
			expect.objectContaining({
				key: "backups/daily/2026-06-17.sql.gz.enc",
				kind: "daily",
				date: "2026-06-17",
			}),
		);

		const run = await req("POST", "/run", admin, {});
		expect(run.status).toBe(201);
		const runInfo = (await run.json()) as { data: { key: string } };
		expect(runInfo.data.key).toMatch(
			/^backups\/daily\/\d{4}-\d{2}-\d{2}\.sql\.gz\.enc$/,
		);
		expect((await req("POST", "/run", mgr, {})).status).toBe(403);
		expect((await req("POST", "/run", admin, { kind: "hourly" })).status).toBe(
			400,
		);
		// PNTC: BKP-N08
		for (const kind of ["weekly", "monthly"]) {
			const before = fakeR2.store.size;
			expect((await req("POST", "/run", admin, { kind })).status).toBe(400);
			expect(fakeR2.store.size).toBe(before);
		}

		const dl = await req("GET", "/daily/2026-06-17/download", admin);
		expect(dl.status).toBe(200);
		expect(dl.headers.get("content-type")).toBe("application/octet-stream");
		expect(dl.headers.get("content-disposition")).toContain(
			"daily-2026-06-17.sql.gz.enc",
		);
		expect(dl.headers.get("cache-control")).toBe("no-store");
		expect(dl.headers.get("x-content-type-options")).toBe("nosniff");
		const dlBytes = new Uint8Array(await dl.arrayBuffer());
		expect(new TextDecoder().decode(dlBytes.subarray(0, 4))).toBe("LKB1");
		// PNTC: BKP-P09
		await Promise.all(pending);
		const logged = await db()
			.prepare(
				"SELECT user_id, details FROM activity_logs WHERE action_type = 'DOWNLOAD' AND entity_type = 'BACKUP' AND entity_id = 'backups/daily/2026-06-17.sql.gz.enc'",
			)
			.all<{ user_id: string; details: string }>();
		expect(logged.results).toHaveLength(1);
		expect(logged.results[0]?.user_id).toBe("adm-bk");
		expect(JSON.parse(logged.results[0]?.details ?? "{}")).toEqual({
			key: "backups/daily/2026-06-17.sql.gz.enc",
			actor: "adm-bk",
		});
		expect(logged.results[0]?.details).not.toContain(PASS);
		// Denied (manager 403) and missing (404) downloads leave no row.
		expect((await req("GET", "/daily/2026-06-17/download", mgr)).status).toBe(
			403,
		);
		expect((await req("GET", "/daily/2999-01-01/download", admin)).status).toBe(
			404,
		);
		await Promise.all(pending);
		const all = await db()
			.prepare(
				"SELECT COUNT(*) AS n FROM activity_logs WHERE action_type = 'DOWNLOAD'",
			)
			.first<{ n: number }>();
		expect(all?.n).toBe(1);
		// 2026-13-45 matches the shape but is not a date: 400, not a RangeError 500.
		for (const bad of ["2026-13-45", "2026-02-30"])
			expect((await req("GET", `/daily/${bad}/download`, admin)).status).toBe(
				400,
			);

		expect(
			(await req("GET", "/hourly/2026-06-17/download", admin)).status,
		).toBe(400);
		expect((await req("GET", "/daily/2999-01-01/download", admin)).status).toBe(
			404,
		);
	});

	it("BKP-P06 HTTP: retention settings default, update admin-only, invalid body 400", async () => {
		expect(await data(await send("GET", "/settings/backup", admin))).toEqual({
			daily: 7,
			weekly: 4,
			monthly: 12,
		});
		expect((await send("GET", "/settings/backup", mgr)).status).toBe(403);
		const put = await send("PUT", "/settings/backup", admin, {
			daily: 3,
			weekly: 2,
			monthly: 6,
		});
		expect(put.status).toBe(200);
		expect(await data(await send("GET", "/settings/backup", admin))).toEqual({
			daily: 3,
			weekly: 2,
			monthly: 6,
		});
		expect(
			(await send("PUT", "/settings/backup", mgr, { daily: 1 })).status,
		).toBe(403);
		expect(
			(await send("PUT", "/settings/backup", admin, { daily: -1 })).status,
		).toBe(400);
		expect(
			(await send("PUT", "/settings/backup", admin, { daily: 1.5 })).status,
		).toBe(400);
	});
});

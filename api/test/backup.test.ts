/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
	backupDate,
	backupKey,
	backupKindsForDate,
	createBackup,
	listBackups,
	parseBackupKey,
	pruneBackups,
	readBackupSettings,
	runScheduledBackups,
	selectExpired,
} from "../src/lib/backup";
import { backupRoutes } from "../src/routes/backups";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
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
	}) as unknown as Env;
const fakeCtx = {
	waitUntil: () => {},
	passThroughOnException: () => {},
} as unknown as ExecutionContext;

async function seedUser(id: string, role: "admin" | "manager" | "cashier") {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, 1, ?, ?)",
		)
		.bind(id, role, `${id}@example.com`, role, now, now)
		.run();
	await db()
		.prepare(
			"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
		)
		.bind(`acc-${id}`, id, id, hash, now, now)
		.run();
	const res = await SELF.fetch("http://localhost:8787/api/auth/sign-in/email", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: "http://localhost:5173",
		},
		body: JSON.stringify({
			email: `${id}@example.com`,
			password: "password123",
		}),
	});
	expect(res.status).toBe(200);
	return res.headers.get("set-cookie")?.split(";")[0] ?? "";
}

async function gunzip(obj: R2ObjectBody): Promise<string> {
	const stream = obj.body.pipeThrough(new DecompressionStream("gzip"));
	return await new Response(stream).text();
}

async function tableCounts(): Promise<Record<string, number>> {
	const { results } = await db()
		.prepare(
			"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf_%' ESCAPE '\\' AND name <> 'd1_migrations' ORDER BY name",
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
			"backups/weekly/2026-02-01.sql.gz",
		);
	});

	it("parses only well-formed backup keys", () => {
		expect(parseBackupKey("backups/monthly/2026-01-01.sql.gz")).toEqual({
			kind: "monthly",
			date: "2026-01-01",
		});
		for (const bad of [
			"backups/hourly/2026-01-01.sql.gz",
			"backups/daily/2026-1-1.sql.gz",
			"backups/daily/2026-01-01.sql",
			"assets/daily/2026-01-01.sql.gz",
			"backups/daily/../2026-01-01.sql.gz",
		])
			expect(parseBackupKey(bad)).toBeNull();
	});

	it("keeps the newest `keep` and expires the rest; keep 0 expires nothing", () => {
		const keys = [
			"backups/daily/2026-01-03.sql.gz",
			"backups/daily/2026-01-01.sql.gz",
			"backups/daily/2026-01-05.sql.gz",
			"backups/daily/2026-01-02.sql.gz",
			"backups/daily/2026-01-04.sql.gz",
		];
		expect(selectExpired(keys, 2)).toEqual([
			"backups/daily/2026-01-03.sql.gz",
			"backups/daily/2026-01-02.sql.gz",
			"backups/daily/2026-01-01.sql.gz",
		]);
		expect(selectExpired(keys, 0)).toEqual([]);
		expect(selectExpired(keys, 99)).toEqual([]);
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
		admin = await seedUser("adm-bk", "admin");
		mgr = await seedUser("mgr-bk", "manager");
		cashier = await seedUser("csh-bk", "cashier");
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES ('bk-prod', ?, 15000, 5000.5, 3)",
			)
			.bind('O\'Brien "Special"')
			.run();
		await db()
			.prepare("INSERT INTO settings (key, value) VALUES ('midtrans', ?)")
			.bind(JSON.stringify({ serverKeyEnc: "aesgcm:v1:ciphertext-only" }))
			.run();
	});

	it("dump contains every table, escapes quotes, and keeps settings ciphertext as-is", async () => {
		const info = await createBackup(
			db(),
			r2(),
			"daily",
			new Date("2026-06-17T03:00:00Z"),
		);
		expect(info).toMatchObject({
			key: "backups/daily/2026-06-17.sql.gz",
			kind: "daily",
			date: "2026-06-17",
		});
		expect(info.size).toBeGreaterThan(0);
		const obj = await r2().get(info.key);
		expect(obj).toBeTruthy();
		const sql = await gunzip(obj as R2ObjectBody);
		const { results } = await db()
			.prepare(
				"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf_%' ESCAPE '\\' AND name <> 'd1_migrations' ORDER BY name",
			)
			.all<{ name: string }>();
		for (const { name } of results) {
			expect(sql, name).toContain(`CREATE TABLE \`${name}\``);
			expect(sql, name).toContain(`-- ${name}\n`);
		}
		expect(sql).toContain('INSERT INTO "products"');
		expect(sql).toContain('INSERT INTO "settings"');
		expect(sql).toContain('INSERT INTO "user"');
		expect(sql).toContain("O''Brien");
		// Nilai settings tersimpan apa adanya: ciphertext tidak pernah didekripsi ke dump.
		expect(sql).toContain("aesgcm:v1:ciphertext-only");
	});

	it("restores the dump into an empty schema with identical per-table row counts", async () => {
		const before = await tableCounts();
		const info = await createBackup(
			db(),
			r2(),
			"daily",
			new Date("2026-06-18T03:00:00Z"),
		);
		const sql = await gunzip((await r2().get(info.key)) as R2ObjectBody);
		for (const name of Object.keys(before))
			await db().prepare(`DROP TABLE "${name}"`).run();
		// D1 exec menolak komentar kosong + BEGIN/COMMIT + statement multi-baris;
		// wrangler d1 execute (jalur restore) menerimanya seperti dump `wrangler d1 export`.
		// Di sini statement dijalankan satu-satu (split sadar trigger BEGIN...END).
		const executable = sql
			.split("\n")
			.filter(
				(l) =>
					!l.startsWith("--") &&
					!l.startsWith("PRAGMA ") &&
					l.trim() !== "BEGIN TRANSACTION;" &&
					l.trim() !== "COMMIT;",
			)
			.join("\n");
		const statements: string[] = [];
		let buf = "";
		for (const piece of executable.split(";\n")) {
			buf = buf ? `${buf};\n${piece}` : piece;
			if (/^\s*CREATE TRIGGER/i.test(buf) && !/\bEND\s*$/.test(buf)) continue;
			if (buf.trim()) statements.push(buf);
			buf = "";
		}
		await db().prepare("PRAGMA foreign_keys=OFF").run();
		for (const stmt of statements) await db().prepare(stmt).run();
		expect(await tableCounts()).toEqual(before);
		const prod = await db()
			.prepare("SELECT name FROM products WHERE id = 'bk-prod'")
			.first<{ name: string }>();
		expect(prod?.name).toBe('O\'Brien "Special"');
	});

	it("retention reads defaults, honors settings, and prune deletes only expired R2 objects", async () => {
		expect(await readBackupSettings(db())).toEqual({
			daily: 7,
			weekly: 4,
			monthly: 12,
		});
		for (let d = 1; d <= 5; d++)
			await r2().put(`backups/daily/2026-03-0${d}.sql.gz`, "x");
		const deleted = await pruneBackups(r2(), "daily", 2);
		expect(deleted).toHaveLength(5);
		const left = (await listBackups(r2()))
			.filter((b) => b.kind === "daily")
			.map((b) => b.date)
			.sort();
		expect(left).toEqual(["2026-06-17", "2026-06-18"]);
		expect(await pruneBackups(r2(), "daily", 0)).toEqual([]);
	});

	it("scheduled run on Sunday the 1st writes all three kinds", async () => {
		const made = await runScheduledBackups(
			db(),
			r2(),
			new Date("2026-02-01T03:00:00Z"),
		);
		expect(made.map((b) => b.kind)).toEqual(["daily", "weekly", "monthly"]);
		for (const b of made) expect(await r2().get(b.key)).toBeTruthy();
	});

	it("HTTP: admin lists, runs, and downloads; manager/cashier are forbidden; bad input rejected", async () => {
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
				key: "backups/daily/2026-06-17.sql.gz",
				kind: "daily",
				date: "2026-06-17",
			}),
		);

		const run = await req("POST", "/run", admin, {});
		expect(run.status).toBe(201);
		const runInfo = (await run.json()) as { data: { key: string } };
		expect(runInfo.data.key).toMatch(
			/^backups\/daily\/\d{4}-\d{2}-\d{2}\.sql\.gz$/,
		);
		expect((await req("POST", "/run", mgr, {})).status).toBe(403);
		expect((await req("POST", "/run", admin, { kind: "hourly" })).status).toBe(
			400,
		);

		const dl = await req("GET", "/daily/2026-06-17/download", admin);
		expect(dl.status).toBe(200);
		expect(dl.headers.get("content-type")).toBe("application/gzip");
		expect(dl.headers.get("content-disposition")).toContain(
			"daily-2026-06-17.sql.gz",
		);
		expect((await dl.arrayBuffer()).byteLength).toBeGreaterThan(0);
		expect(
			(await req("GET", "/hourly/2026-06-17/download", admin)).status,
		).toBe(400);
		expect((await req("GET", "/daily/2999-01-01/download", admin)).status).toBe(
			404,
		);
	});

	it("HTTP: retention settings default, update admin-only, invalid body 400", async () => {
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

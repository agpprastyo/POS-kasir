/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedManager(id: string, role = "manager") {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, 'm', ?, 1, ?, ?, 1, ?, ?)",
		)
		.bind(id, `${id}@example.com`, role, `role-${role}`, now, now)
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

type Fail = { success: boolean; message: string; details?: unknown };

describe("product validation", () => {
	let mgr = "";
	let productId = "";
	let admin = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}/products${path}`, {
			method,
			headers: { Cookie: mgr, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const optionRows = async (id: string) =>
		(
			await db()
				.prepare(
					"SELECT COUNT(*) AS n FROM product_options WHERE product_id = ?",
				)
				.bind(id)
				.first<{ n: number }>()
		)?.n;
	const expect400 = async (res: Response, message: string) => {
		expect(res.status).toBe(400);
		const body = (await res.json()) as Fail;
		expect(body).toMatchObject({ success: false, message });
		expect(body.details).toBeDefined();
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedManager("mgr-prod");
		admin = await seedManager("adm-prod", "admin");
		const res = await call("POST", "", { name: "Kopi", price: 1000 });
		expect(res.status).toBe(201);
		productId = ((await res.json()) as { data: { id: string } }).data.id;
	});

	it("POST /products without name: 400", async () => {
		await expect400(
			await call("POST", "", { price: 1000 }),
			"Validation error",
		);
	});

	it("POST /products with negative price: 400", async () => {
		await expect400(
			await call("POST", "", { name: "X", price: -1 }),
			"Validation error",
		);
	});

	it("PROD-N15 POST /products with decimal costPrice: 400 (#361)", async () => {
		await expect400(
			await call("POST", "", { name: "X", price: 1000, costPrice: 2500.5 }),
			"Validation error",
		);
	});

	it("PROD-N15 PATCH /products/:id with decimal costPrice: 400 (#361)", async () => {
		await expect400(
			await call("PATCH", `/${productId}`, { costPrice: 0.1 }),
			"Validation error",
		);
	});

	it("PROD-N16 unknown categoryId on POST: 400, no product row, no activity row (#420)", async () => {
		const res = await call("POST", "", {
			name: "Ghost-420",
			price: 1,
			categoryId: 99999,
		});
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			success: false,
			message: "Category not found",
		});
		const count = (table: string, col: string) =>
			db()
				.prepare(
					`SELECT count(*) AS n FROM ${table} WHERE ${col} LIKE '%Ghost-420%'`,
				)
				.first<{ n: number }>();
		expect((await count("products", "name"))?.n).toBe(0);
		expect((await count("activity_logs", "details"))?.n).toBe(0);
	});

	it("PROD-N16 unknown categoryId on PATCH: 400, product unchanged, no activity row (#420)", async () => {
		const res = await call("PATCH", `/${productId}`, { categoryId: 99999 });
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			success: false,
			message: "Category not found",
		});
		const row = await db()
			.prepare("SELECT category_id FROM products WHERE id = ?")
			.bind(productId)
			.first<{ category_id: number | null }>();
		expect(row?.category_id).toBeNull();
		const logs = await db()
			.prepare(
				"SELECT id FROM activity_logs WHERE entity_id = ? AND action_type = 'UPDATE'",
			)
			.bind(productId)
			.all();
		expect(logs.results).toHaveLength(0);
	});

	it("PROD-N16 non-positive categoryId: 400", async () => {
		await expect400(
			await call("POST", "", { name: "X", price: 1, categoryId: 0 }),
			"Validation error",
		);
	});

	it("PROD-P02 existing categoryId on POST and PATCH: 201 and 200 (#420)", async () => {
		const cat = await db()
			.prepare("INSERT INTO categories (name) VALUES ('Cat-420') RETURNING id")
			.first<{ id: number }>();
		const res = await call("POST", "", {
			name: "Cat-prod",
			price: 1,
			categoryId: cat?.id,
		});
		expect(res.status).toBe(201);
		const id = ((await res.json()) as { data: { id: string } }).data.id;
		const patched = await call("PATCH", `/${id}`, { categoryId: cat?.id });
		expect(patched.status).toBe(200);
	});

	it("PATCH /products/:id with wrong type: 400", async () => {
		await expect400(
			await call("PATCH", `/${productId}`, { price: "abc" }),
			"Validation error",
		);
	});

	it("POST /products/:id/options without name: 400", async () => {
		await expect400(
			await call("POST", `/${productId}/options`, { additionalPrice: 1 }),
			"Validation error",
		);
	});

	it("POST /products/:id/options with additionalPrice 'abc': 400", async () => {
		await expect400(
			await call("POST", `/${productId}/options`, {
				name: "Large",
				additionalPrice: "abc",
			}),
			"Validation error",
		);
	});

	it("POST /products/:id/options valid: 201", async () => {
		const res = await call("POST", `/${productId}/options`, {
			name: "Large",
			additionalPrice: 500,
		});
		expect(res.status).toBe(201);
	});

	it("PROD-N19 option for missing or trashed product: 404, nothing stored, no log row", async () => {
		const trashed = (
			(await (await call("POST", "", { name: "Gone", price: 1 })).json()) as {
				data: { id: string };
			}
		).data.id;
		await db()
			.prepare("UPDATE products SET deleted_at = datetime('now') WHERE id = ?")
			.bind(trashed)
			.run();
		for (const id of ["nope", trashed]) {
			const res = await call("POST", `/${id}/options`, {
				name: "L",
				additionalPrice: 1,
			});
			expect(res.status).toBe(404);
			expect(await optionRows(id)).toBe(0);
		}
		expect(
			(
				await db()
					.prepare(
						"SELECT id FROM activity_logs WHERE entity_id = 'nope' OR (entity_id = ? AND action_type = 'CREATE' AND details LIKE '%optionId%')",
					)
					.bind(trashed)
					.all()
			).results,
		).toHaveLength(0);
	});

	it("PROD-N19 option additionalPrice negative or fractional: 400, nothing stored", async () => {
		const before = await optionRows(productId);
		for (const additionalPrice of [-1, -5000, 1.5]) {
			await expect400(
				await call("POST", `/${productId}/options`, {
					name: "Bad",
					additionalPrice,
				}),
				"Validation error",
			);
		}
		expect(await optionRows(productId)).toBe(before);
	});

	it("PROD-N19 option price 0 and omitted accepted; one CREATE log row each", async () => {
		const id = (
			(await (await call("POST", "", { name: "Teh", price: 1 })).json()) as {
				data: { id: string };
			}
		).data.id;
		for (const body of [{ name: "Z", additionalPrice: 0 }, { name: "O" }]) {
			const res = await call("POST", `/${id}/options`, body);
			expect(res.status).toBe(201);
			expect(
				((await res.json()) as { data: { additionalPrice: number } }).data
					.additionalPrice,
			).toBe(0);
		}
		await vi.waitFor(async () =>
			expect(
				(
					await db()
						.prepare(
							"SELECT id FROM activity_logs WHERE entity_id = ? AND action_type = 'CREATE' AND details LIKE '%optionId%'",
						)
						.bind(id)
						.all()
				).results,
			).toHaveLength(2),
		);
	});

	const seedTrashed = async (name: string, trashed: boolean) => {
		const id = (
			(await (
				await call("POST", "", { name, price: 5, stock: 50 })
			).json()) as {
				data: { id: string };
			}
		).data.id;
		if (trashed)
			await db()
				.prepare(
					"UPDATE products SET deleted_at = datetime('now') WHERE id = ?",
				)
				.bind(id)
				.run();
		return id;
	};
	const restore = (id: string) =>
		SELF.fetch(`${API}/products/trash/${id}/restore`, {
			method: "POST",
			headers: { Cookie: admin },
		});
	const rowOf = (id: string) =>
		db()
			.prepare(
				"SELECT name, price, stock, deleted_at FROM products WHERE id = ?",
			)
			.bind(id)
			.first();
	const updateLogs = async (id: string) =>
		(
			await db()
				.prepare(
					"SELECT id FROM activity_logs WHERE entity_id = ? AND action_type = 'UPDATE'",
				)
				.bind(id)
				.all()
		).results;

	it("PROD-N20 PATCH on trashed product: 404, row unchanged, no history or log", async () => {
		const id = await seedTrashed("Trashed-416", true);
		const before = await rowOf(id);
		for (const body of [{ name: "edited", price: 9 }, { stock: 7 }]) {
			const res = await call("PATCH", `/${id}`, body);
			expect(res.status).toBe(404);
			expect(await res.json()).toMatchObject({ message: "Product not found" });
		}
		expect(await rowOf(id)).toEqual(before);
		expect(
			(
				await db()
					.prepare("SELECT id FROM stock_history WHERE product_id = ?")
					.bind(id)
					.all()
			).results,
		).toHaveLength(0);
		expect(await updateLogs(id)).toHaveLength(0);
	});

	it("PROD-N21 restore of a live product: 404, row unchanged, no log", async () => {
		const id = await seedTrashed("Live-416", false);
		const before = await rowOf(id);
		const res = await restore(id);
		expect(res.status).toBe(404);
		expect(await rowOf(id)).toEqual(before);
		expect(await updateLogs(id)).toHaveLength(0);
	});

	it("PROD-P16 restore of a trashed product: 200, deleted_at NULL, one activity row", async () => {
		const id = await seedTrashed("Restore-416", true);
		const res = await restore(id);
		expect(res.status).toBe(200);
		expect((await rowOf(id))?.deleted_at).toBeNull();
		await vi.waitFor(async () => expect(await updateLogs(id)).toHaveLength(1));
	});
});

describe("product image upload", () => {
	let mgr = "";
	const upload = (id: string, cookie = mgr) => {
		const body = new FormData();
		body.set(
			"image",
			new File([new Uint8Array([1, 2, 3])], "a.png", { type: "image/png" }),
		);
		return SELF.fetch(`${API}/products/${id}/image`, {
			method: "POST",
			headers: {
				...(cookie ? { Cookie: cookie } : {}),
				Origin: "http://localhost:5173",
			},
			body,
		});
	};
	const logs = async (id: string) =>
		(
			await db()
				.prepare("SELECT id FROM activity_logs WHERE entity_id = ?")
				.bind(id)
				.all()
		).results;
	const r2Keys = async (id: string) =>
		(await (env as TestEnv).R2.list({ prefix: `products/${id}-` })).objects.map(
			(o) => o.key,
		);

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedManager("mgr-img");
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES ('p-img', 'A', 100, 50, 1)",
			)
			.run();
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock, deleted_at) VALUES ('p-img-del', 'B', 100, 50, 1, datetime('now'))",
			)
			.run();
	});

	it("PROD-P14 uploads to R2, sets image_url, writes one log row", async () => {
		const res = await upload("p-img");
		expect(res.status).toBe(200);
		const { imageUrl } = ((await res.json()) as { data: { imageUrl: string } })
			.data;
		expect(imageUrl).toMatch(/^\/api\/v1\/assets\/products\/p-img-/);
		expect(await r2Keys("p-img")).toHaveLength(1);
		const row = await db()
			.prepare("SELECT image_url FROM products WHERE id = 'p-img'")
			.first<{ image_url: string }>();
		expect(row?.image_url).toBe(imageUrl);
		await vi.waitFor(async () => expect(await logs("p-img")).toHaveLength(1));
	});

	it("PROD-N12 missing or soft-deleted product: 404, no R2 put, no log row", async () => {
		const put = vi.spyOn((env as TestEnv).R2, "put");
		try {
			for (const id of ["p-none", "p-img-del"]) {
				const res = await upload(id);
				expect(res.status).toBe(404);
				expect(await r2Keys(id)).toHaveLength(0);
				expect(await logs(id)).toHaveLength(0);
			}
			expect(put).not.toHaveBeenCalled();
		} finally {
			put.mockRestore();
		}
	});

	it("PROD-N13 failed DB update after upload deletes the R2 object", async () => {
		await db()
			.prepare(
				"CREATE TRIGGER img_fail BEFORE UPDATE OF image_url ON products WHEN NEW.id = 'p-img-fail' BEGIN SELECT RAISE(ABORT, 'boom'); END",
			)
			.run();
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES ('p-img-fail', 'C', 100, 50, 1)",
			)
			.run();
		const res = await upload("p-img-fail");
		expect(res.status).toBe(500);
		expect(await r2Keys("p-img-fail")).toHaveLength(0);
		expect(await logs("p-img-fail")).toHaveLength(0);
	});

	it("PROD-N14 unauthenticated upload: 401, nothing stored", async () => {
		const res = await upload("p-img", "");
		expect(res.status).toBe(401);
		expect(await r2Keys("p-img")).toHaveLength(0);
	});
});

/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { seedAndSignIn, seedProduct } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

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
		mgr = await seedAndSignIn("mgr-prod", "manager", { name: "m" });
		admin = await seedAndSignIn("adm-prod", "admin", { name: "m" });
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
		mgr = await seedAndSignIn("mgr-img", "manager", { name: "m" });
		await seedProduct("p-img", {
			name: "A",
			price: 100,
			costPrice: 50,
			stock: 1,
		});
		await seedProduct("p-img-del", {
			name: "B",
			price: 100,
			costPrice: 50,
			stock: 1,
			deleted: true,
		});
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
		await seedProduct("p-img-fail", {
			name: "C",
			price: 100,
			costPrice: 50,
			stock: 1,
		});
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

describe("product barcode, sku and pagination (#526)", () => {
	let mgr = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}/products${path}`, {
			method,
			headers: { Cookie: mgr, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	type P = {
		id: string;
		name: string;
		barcode: string | null;
		sku: string | null;
	};
	const make = async (body: Record<string, unknown>) => {
		const res = await call("POST", "", { price: 1, ...body });
		return { res, data: ((await res.json()) as { data: P }).data };
	};
	const names = (rows: P[]) => rows.map((r) => r.name);
	const trash = (id: string) =>
		db()
			.prepare("UPDATE products SET deleted_at = datetime('now') WHERE id = ?")
			.bind(id)
			.run();

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedAndSignIn("mgr-code", "manager", { name: "m" });
	});

	// PNTC: PROD-P17
	it("PROD-P17 barcode and sku are stored trimmed, returned on create, detail, list and PATCH", async () => {
		const { res, data } = await make({
			name: "Code-A",
			barcode: " 8991234567890 ",
			sku: "SKU-A",
		});
		expect(res.status).toBe(201);
		expect(data).toMatchObject({ barcode: "8991234567890", sku: "SKU-A" });
		const detail = (await (await call("GET", `/${data.id}`)).json()) as {
			data: P;
		};
		expect(detail.data).toMatchObject({
			barcode: "8991234567890",
			sku: "SKU-A",
		});
		const patched = (await (
			await call("PATCH", `/${data.id}`, { sku: "SKU-A2" })
		).json()) as { data: P };
		expect(patched.data).toMatchObject({
			barcode: "8991234567890",
			sku: "SKU-A2",
		});
		const list = (await (await call("GET", "")).json()) as { data: P[] };
		expect(list.data.find((p) => p.id === data.id)).toMatchObject({
			barcode: "8991234567890",
			sku: "SKU-A2",
		});
	});

	// PNTC: PROD-P18
	it("PROD-P18 empty or blank barcode/sku is stored as null, many products may have none; PATCH null clears", async () => {
		for (const name of ["Nul-1", "Nul-2"]) {
			const { res, data } = await make({ name, barcode: "", sku: "   " });
			expect(res.status).toBe(201);
			expect(data).toMatchObject({ barcode: null, sku: null });
		}
		const { data } = await make({ name: "Nul-3" });
		expect(data).toMatchObject({ barcode: null, sku: null });
		const { data: coded } = await make({ name: "Nul-4", barcode: "CLR-1" });
		const cleared = (await (
			await call("PATCH", `/${coded.id}`, { barcode: "" })
		).json()) as { data: P };
		expect(cleared.data.barcode).toBeNull();
	});

	// PNTC: PROD-P19
	it("PROD-P19 GET /products?barcode= returns only the exact match", async () => {
		await make({ name: "Bar-1", barcode: "LOOK-1" });
		await make({ name: "Bar-2", barcode: "LOOK-12" });
		const hit = (await (await call("GET", "?barcode=LOOK-1")).json()) as {
			data: P[];
		};
		expect(names(hit.data)).toEqual(["Bar-1"]);
		const miss = (await (await call("GET", "?barcode=LOOK")).json()) as {
			data: P[];
		};
		expect(miss.data).toEqual([]);
	});

	// PNTC: PROD-P20
	it("PROD-P20 GET /products without page/limit keeps the bare-array envelope; with them adds total/page/limit", async () => {
		for (const name of ["Pg-1", "Pg-2", "Pg-3"]) await make({ name });
		await make({ name: "LOOK-1 hit", barcode: "LOOK-1" });
		const legacy = (await (await call("GET", "")).json()) as Record<
			string,
			unknown
		>;
		expect(Object.keys(legacy)).toEqual(["success", "message", "data"]);
		expect(Array.isArray(legacy.data)).toBe(true);
		const all = (legacy.data as P[]).length;

		const paged = (await (await call("GET", "?page=1&limit=2")).json()) as {
			success: boolean;
			message: string;
			data: P[];
			total: number;
			page: number;
			limit: number;
		};
		expect(paged).toMatchObject({
			success: true,
			message: "Success",
			total: all,
			page: 1,
			limit: 2,
		});
		expect(paged.data).toHaveLength(2);
		const p2 = (await (await call("GET", "?page=2&limit=2")).json()) as {
			data: P[];
		};
		expect(p2.data.map((p) => p.id)).not.toContain(paged.data[0]?.id);
		const last = (await (await call("GET", `?page=${all}&limit=1`)).json()) as {
			data: P[];
			page: number;
			limit: number;
		};
		expect(last).toMatchObject({ page: all, limit: 1 });
		expect(last.data).toHaveLength(1);
		const beyond = (await (
			await call("GET", `?page=${all + 1}&limit=1`)
		).json()) as { data: P[]; total: number };
		expect(beyond).toMatchObject({ data: [], total: all });
		const onlyLimit = (await (await call("GET", "?limit=3")).json()) as {
			page: number;
			limit: number;
		};
		expect(onlyLimit).toMatchObject({ page: 1, limit: 3 });
		const onlyPage = (await (await call("GET", "?page=1")).json()) as {
			limit: number;
		};
		expect(onlyPage.limit).toBe(20);
		const withBarcode = (await (
			await call("GET", "?barcode=LOOK-1&page=1&limit=10")
		).json()) as { data: P[]; total: number };
		expect(withBarcode.total).toBe(1);
	});

	// PNTC: PROD-N23
	it("PROD-N23 duplicate barcode or sku on POST/PATCH: 409, nothing written, no activity row", async () => {
		const { data: a } = await make({
			name: "Dup-A",
			barcode: "DUP-B",
			sku: "DUP-S",
		});
		const { data: b } = await make({
			name: "Dup-B",
			barcode: "DUP-B2",
			sku: "DUP-S2",
		});
		const logsBefore = (
			await db()
				.prepare("SELECT count(*) AS n FROM activity_logs")
				.first<{ n: number }>()
		)?.n;
		for (const [body, message] of [
			[{ barcode: "DUP-B" }, "Barcode already exists"],
			[{ sku: "DUP-S" }, "SKU already exists"],
		] as const) {
			const res = await call("POST", "", { name: "Dup-C", price: 1, ...body });
			expect(res.status).toBe(409);
			expect(await res.json()).toMatchObject({ success: false, message });
			const patch = await call("PATCH", `/${b.id}`, body);
			expect(patch.status).toBe(409);
			expect(await patch.json()).toMatchObject({ success: false, message });
		}
		expect(
			(await db().prepare("SELECT id FROM products WHERE name = 'Dup-C'").all())
				.results,
		).toHaveLength(0);
		const row = await db()
			.prepare("SELECT barcode, sku FROM products WHERE id = ?")
			.bind(b.id)
			.first();
		expect(row).toEqual({ barcode: "DUP-B2", sku: "DUP-S2" });
		await vi.waitFor(async () =>
			expect(
				(
					await db()
						.prepare("SELECT count(*) AS n FROM activity_logs")
						.first<{ n: number }>()
				)?.n,
			).toBe(logsBefore),
		);
		// a product may keep its own code on PATCH
		expect(
			(await call("PATCH", `/${a.id}`, { barcode: "DUP-B", name: "Dup-A2" }))
				.status,
		).toBe(200);
	});

	// PNTC: PROD-N24
	it("PROD-N24 barcode/sku over 64 chars, non-string, and bad page/limit/barcode query: 400", async () => {
		for (const body of [
			{ barcode: "x".repeat(65) },
			{ sku: "x".repeat(65) },
			{ barcode: 123 },
			{ sku: ["a"] },
		]) {
			expect(
				(await call("POST", "", { name: "Bad", price: 1, ...body })).status,
			).toBe(400);
		}
		expect(
			(
				await call("POST", "", {
					name: "Max",
					price: 1,
					barcode: "x".repeat(64),
				})
			).status,
		).toBe(201);
		for (const q of [
			"?page=0",
			"?page=-1",
			"?page=abc",
			"?page=1.5",
			"?limit=0",
			"?limit=101",
			"?limit=abc",
			"?barcode=",
			"?barcode=%20",
			"?search=",
			"?search=%20",
			`?search=${"x".repeat(101)}`,
			"?category_id=0",
			"?category_id=abc",
			"?category_id=1.5",
		]) {
			const res = await call("GET", q);
			expect(res.status, q).toBe(400);
			expect(await res.json()).toMatchObject({
				success: false,
				message: "Validation error",
			});
		}
		expect((await call("GET", "?page=1&limit=100")).status).toBe(200);
		expect(
			(await db().prepare("SELECT id FROM products WHERE name = 'Bad'").all())
				.results,
		).toHaveLength(0);
	});
	// PNTC: PROD-P23
	it("PROD-P23 paged list filters by search and category_id; total follows the filters", async () => {
		const { results } = await db()
			.prepare("INSERT INTO categories (name) VALUES ('Cat-534') RETURNING id")
			.run<{ id: number }>();
		const catId = results[0]?.id as number;
		await make({ name: "Flt Teh Manis", categoryId: catId, sku: "FLT-SKU" });
		await make({ name: "Flt Kopi", categoryId: catId, barcode: "FLT-BAR" });
		await make({ name: "Flt 50%_off" });
		await make({ name: "Flt 50xxoff" });
		const { data: gone } = await make({ name: "Flt Teh Gone" });
		await trash(gone.id);
		type Page = { data: P[]; total: number; page: number; limit: number };
		const get = async (q: string) =>
			(await (await call("GET", `?${q}`)).json()) as Page;

		const teh = await get("page=1&limit=20&search=TEH%20MAN");
		expect(names(teh.data)).toEqual(["Flt Teh Manis"]);
		expect(teh.total).toBe(1);
		expect(names((await get("page=1&search=flt-sku")).data)).toEqual([
			"Flt Teh Manis",
		]);
		expect(names((await get("page=1&search=flt-bar")).data)).toEqual([
			"Flt Kopi",
		]);
		const cat = await get(`page=1&limit=1&category_id=${catId}`);
		expect(cat.data).toHaveLength(1);
		expect(cat.total).toBe(2);
		const both = await get(`page=1&category_id=${catId}&search=kopi`);
		expect(names(both.data)).toEqual(["Flt Kopi"]);
		expect(both.total).toBe(1);
		const wild = await get("page=1&search=50%25_off");
		expect(names(wild.data)).toEqual(["Flt 50%_off"]);
		expect(wild.total).toBe(1);
		const none = await get("limit=5&search=zzz-nothing");
		expect(none).toMatchObject({ data: [], total: 0, page: 1, limit: 5 });
		const legacy = (await (await call("GET", "?search=Flt%20Kopi")).json()) as {
			data: P[];
		};
		expect(names(legacy.data)).toEqual(["Flt Kopi"]);
	});

	// PNTC: PROD-N27
	it("PROD-N27 duplicate code held by a trashed product: 409 message says so", async () => {
		const { data: t } = await make({
			name: "Trash-Holder",
			barcode: "TRSH-B",
			sku: "TRSH-S",
		});
		const { data: live } = await make({ name: "Trash-Live" });
		await trash(t.id);
		for (const [body, label] of [
			[{ barcode: "TRSH-B" }, "Barcode"],
			[{ sku: "TRSH-S" }, "SKU"],
		] as const) {
			for (const res of [
				await call("POST", "", { name: "Trash-New", price: 1, ...body }),
				await call("PATCH", `/${live.id}`, body),
			]) {
				expect(res.status).toBe(409);
				const json = (await res.json()) as Fail;
				expect(json.success).toBe(false);
				expect(json.message).toMatch(
					new RegExp(`^${label} already exists \\(held by a trashed product`),
				);
			}
		}
	});

	// PNTC: PROD-N28
	it("PROD-N28 PATCH with stock change plus duplicate code: 409, stock unchanged, no stock_history row", async () => {
		await make({ name: "Atom-A", barcode: "ATOM-B", sku: "ATOM-S" });
		const { data: b } = await make({ name: "Atom-B", stock: 5 });
		for (const body of [{ barcode: "ATOM-B" }, { sku: "ATOM-S" }]) {
			const res = await call("PATCH", `/${b.id}`, { stock: 9, ...body });
			expect(res.status).toBe(409);
		}
		const row = await db()
			.prepare("SELECT stock, barcode, sku FROM products WHERE id = ?")
			.bind(b.id)
			.first();
		expect(row).toEqual({ stock: 5, barcode: null, sku: null });
		expect(
			(
				await db()
					.prepare(
						"SELECT count(*) AS n FROM stock_history WHERE product_id = ?",
					)
					.bind(b.id)
					.first<{ n: number }>()
			)?.n,
		).toBe(0);
	});
});

describe("product stock-history, options, and adjust-stock", () => {
	let mgr = "";
	let productId = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}/products${path}`, {
			method,
			headers: { Cookie: mgr, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedAndSignIn("mgr-adj", "manager", { name: "mgr" });
		const res = await call("POST", "", { name: "Teh", price: 5000, stock: 10 });
		expect(res.status).toBe(201);
		productId = ((await res.json()) as { data: { id: string } }).data.id;
	});

	it("handles POST /:id/adjust-stock validation, 404, restock, opname, and GET stock-history", async () => {
		expect(
			(await call("POST", `/${productId}/adjust-stock`, { mode: "bad" }))
				.status,
		).toBe(400);
		expect(
			(
				await call("POST", `/${productId}/adjust-stock`, {
					mode: "restock",
					quantity: 0,
				})
			).status,
		).toBe(400);
		expect(
			(
				await call("POST", "/missing-id/adjust-stock", {
					mode: "restock",
					quantity: 5,
				})
			).status,
		).toBe(404);

		const restock = await call("POST", `/${productId}/adjust-stock`, {
			mode: "restock",
			quantity: 5,
			costPrice: 3000,
		});
		expect(restock.status).toBe(200);
		expect(
			((await restock.json()) as { data: { newStock: number } }).data.newStock,
		).toBe(15);

		const opname = await call("POST", `/${productId}/adjust-stock`, {
			mode: "opname",
			quantity: 12,
			reason: "Hitung fisik",
		});
		expect(opname.status).toBe(200);
		expect(
			((await opname.json()) as { data: { changeAmount: number } }).data
				.changeAmount,
		).toBe(-3);

		const hist = await call("GET", `/${productId}/stock-history`);
		expect(hist.status).toBe(200);
		const rows = ((await hist.json()) as { data: unknown[] }).data;
		expect(rows.length).toBeGreaterThanOrEqual(2);
	});

	it("handles POST /:product_id/options creation, validation, and 404", async () => {
		expect(
			(await call("POST", `/${productId}/options`, { name: "" })).status,
		).toBe(400);
		expect(
			(await call("POST", "/missing-id/options", { name: "Large" })).status,
		).toBe(404);

		const okRes = await call("POST", `/${productId}/options`, {
			name: "Large",
			additionalPrice: 2000,
			groupName: "Ukuran",
			isRequired: true,
			maxSelect: 1,
			stock: 20,
		});
		expect(okRes.status).toBe(201);
		const data = ((await okRes.json()) as { data: { name: string } }).data;
		expect(data.name).toBe("Large");
	});
});

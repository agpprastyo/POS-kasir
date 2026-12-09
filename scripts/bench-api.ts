/**
 * API latency benchmark (#169 stage 3). Zero dependencies, run from repo root:
 *   bun scripts/bench-api.ts
 * Env: BENCH_URL (default http://localhost:8787), BENCH_ORIGIN (Origin header, derived from BENCH_URL),
 * BENCH_CLIENTS (10), BENCH_ITERATIONS (30),
 * CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET (Cloudflare Access service token, staging).
 * Exit 1 when a p95 passes perf/api-budget.json or any request fails.
 */
import budget from "../perf/api-budget.json";

const BASE = (process.env.BENCH_URL ?? "http://localhost:8787").replace(
	/\/+$/,
	"",
);
const CLIENTS = Number(process.env.BENCH_CLIENTS ?? 10);
const ITERATIONS = Number(process.env.BENCH_ITERATIONS ?? 30);
const EMAIL = "admin@example.com";
const PASSWORD = "passwordrahasia";
const PREFIX = "E2E-";

// The run writes data (orders, a product): only local or staging, never production.
const { hostname } = new URL(BASE);
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
if (!isLocal && !hostname.startsWith("staging-")) {
	console.error(
		`Refusing BENCH_URL=${BASE}: benchmark writes test data, only localhost or a staging-* host is allowed.`,
	);
	process.exit(2);
}
if (!(CLIENTS > 0 && ITERATIONS > 0)) {
	console.error("BENCH_CLIENTS and BENCH_ITERATIONS must be positive numbers");
	process.exit(2);
}

// better-auth rejects POSTs without an allowed Origin (403 MISSING_OR_NULL_ORIGIN).
const ORIGIN =
	process.env.BENCH_ORIGIN ??
	(isLocal
		? "http://localhost:5173"
		: `${new URL(BASE).protocol}//${hostname.replace("staging-api-", "staging-app-")}`);
const baseHeaders: Record<string, string> = { Origin: ORIGIN };
if (process.env.CF_ACCESS_CLIENT_ID && process.env.CF_ACCESS_CLIENT_SECRET) {
	baseHeaders["CF-Access-Client-Id"] = process.env.CF_ACCESS_CLIENT_ID;
	baseHeaders["CF-Access-Client-Secret"] = process.env.CF_ACCESS_CLIENT_SECRET;
}

// The API rate-limits 120 req/60 s per CF-Connecting-IP. Locally the header is client-controlled,
// so a random one per request keeps the limiter out of the measurement. Staging/production
// edges overwrite it: there the limiter (and any zone rule) still applies and shows up as errors.
const spoofIp = (): Record<string, string> =>
	isLocal
		? {
				"CF-Connecting-IP": `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`,
			}
		: {};

type Json = { data?: { id?: string } & Record<string, unknown> };

async function login(): Promise<string> {
	const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
		method: "POST",
		headers: {
			...baseHeaders,
			...spoofIp(),
			"Content-Type": "application/json",
		},
		body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
	});
	if (!res.ok) throw new Error(`login failed: HTTP ${res.status}`);
	const cookie = res.headers
		.getSetCookie()
		.map((c) => c.split(";")[0])
		.join("; ");
	if (!cookie) throw new Error("login returned no session cookie");
	return cookie;
}

type Call = (
	method: string,
	path: string,
	body?: unknown,
	extra?: Record<string, string>,
) => Promise<Response>;

const caller =
	(cookie: string): Call =>
	(method, path, body, extra) =>
		fetch(`${BASE}/api/v1${path}`, {
			method,
			headers: {
				...baseHeaders,
				...spoofIp(),
				Cookie: cookie,
				...(body === undefined ? {} : { "Content-Type": "application/json" }),
				...extra,
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});

const json = (res: Response) => res.json() as Promise<Json>;

const names = Object.keys(budget.p95Ms);
const [PRODUCTS, CHECKOUT, SALES, DASHBOARD] = names as [
	string,
	string,
	string,
	string,
];
const samples = new Map<string, { ms: number[]; errors: number }>(
	names.map((n) => [n, { ms: [], errors: 0 }]),
);

async function timed(name: string, run: () => Promise<boolean>) {
	const s = samples.get(name);
	if (!s) throw new Error(`unknown endpoint ${name}`);
	const t0 = performance.now();
	let ok = false;
	try {
		ok = await run();
	} catch {}
	s.ms.push(performance.now() - t0);
	if (!ok) s.errors++;
}

const day = (offset: number) =>
	new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
const range = `?startDate=${day(30)}&endDate=${day(0)}`;

async function checkout(call: Call, productId: string): Promise<boolean> {
	const created = await call(
		"POST",
		"/orders",
		{ type: "take_away", items: [{ productId, quantity: 1 }] },
		{ "Idempotency-Key": crypto.randomUUID() },
	);
	const id = (await json(created)).data?.id;
	if (!created.ok || !id) return false;
	const paid = await call(
		"POST",
		`/orders/${id}/pay/manual`,
		{ paymentMethodId: 1 },
		{ "Idempotency-Key": crypto.randomUUID() },
	);
	await paid.arrayBuffer();
	return paid.ok;
}

async function client(cookie: string, productId: string) {
	const call = caller(cookie);
	const get = (path: string) => async () => {
		const res = await call("GET", path);
		await res.arrayBuffer();
		return res.ok;
	};
	for (let i = 0; i < ITERATIONS; i++) {
		await timed(PRODUCTS, get("/products"));
		await timed(CHECKOUT, () => checkout(call, productId));
		await timed(SALES, get(`/reports/sales${range}`));
		await timed(DASHBOARD, get(`/reports/dashboard-summary${range}`));
	}
}

// Nearest-rank percentile on a sorted array.
const pct = (sorted: number[], p: number) =>
	sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;

async function main() {
	const cookies = await Promise.all(Array.from({ length: CLIENTS }, login));
	const admin = caller(cookies[0] as string);

	// Own product with enough stock so the seeded demo stock is never touched.
	const product = await admin("POST", "/products", {
		name: `${PREFIX}bench-${Date.now()}`,
		price: 1000,
		costPrice: 500,
		stock: CLIENTS * ITERATIONS + 10,
	});
	const productId = (await json(product)).data?.id;
	if (!product.ok || !productId) {
		throw new Error(`create test product failed: HTTP ${product.status}`);
	}

	// Orders attach to any open shift; open one only when none exists, close only ours.
	const current = await json(await admin("GET", "/shifts/current"));
	let openedShift = false;
	if (!current.data) {
		const start = await admin("POST", "/shifts/start", { startingCash: 0 });
		if (!start.ok) throw new Error(`open shift failed: HTTP ${start.status}`);
		openedShift = true;
	}

	const t0 = performance.now();
	let elapsed = 0;
	try {
		await Promise.all(cookies.map((c) => client(c, productId)));
		elapsed = (performance.now() - t0) / 1000;
	} finally {
		if (openedShift) await admin("POST", "/shifts/end", {});
		await admin("DELETE", `/products/${productId}`);
	}

	let failed = false;
	const rows: string[] = [];
	for (const name of names) {
		const s = samples.get(name);
		if (!s) continue;
		const sorted = [...s.ms].sort((a, b) => a - b);
		const p95 = pct(sorted, 95);
		const limit = budget.p95Ms[name as keyof typeof budget.p95Ms];
		const errRate = (s.errors / s.ms.length) * 100;
		const bad = p95 > limit || errRate > budget.maxErrorRate;
		failed ||= bad;
		rows.push(
			`| ${name} | ${s.ms.length} | ${pct(sorted, 50).toFixed(0)} | ${p95.toFixed(0)} | ${pct(sorted, 99).toFixed(0)} | ${(s.ms.length / elapsed).toFixed(1)} | ${errRate.toFixed(1)}% (${s.errors}) | ${limit} | ${bad ? "FAIL" : "ok"} |`,
		);
	}
	console.log(
		`Benchmark API: ${BASE}, ${CLIENTS} clients x ${ITERATIONS} iterations, ${elapsed.toFixed(1)} s\n`,
	);
	console.log(
		"| Endpoint | Requests | p50 (ms) | p95 (ms) | p99 (ms) | Throughput (req/s) | Errors | p95 target (ms) | Status |",
	);
	console.log("|---|---:|---:|---:|---:|---:|---:|---:|---|");
	console.log(rows.join("\n"));
	if (failed) process.exit(1);
}

main().catch((err) => {
	console.error(String(err));
	process.exit(1);
});

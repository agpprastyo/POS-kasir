/**
 * API latency benchmark (#169 stage 3). Zero dependencies, run from repo root:
 *   bun scripts/bench-api.ts
 * Env: BENCH_URL (default http://localhost:8787), BENCH_ORIGIN (Origin header, derived from BENCH_URL),
 * BENCH_CLIENTS (10), BENCH_ITERATIONS (30), BENCH_DELAY_MS (0, sleep per client between iterations),
 * CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET (Cloudflare Access service token, staging),
 * E2E_ADMIN_PASSWORD (demo admin password if rotated, default passwordrahasia).
 * Percentiles use successful requests only. RTT = p50 of 10 GET /healthz (sleeping BENCH_DELAY_MS between).
 * "Net p95" = p95 - RTT x sequential requests of the flow (1; checkout = 2), so a runner far from the edge
 * is not charged for internet latency. perf/api-budget.json is compared with net p95. Exit 1 when a net p95
 * passes it, any request fails, or any request got HTTP 429 (rate-limited run: latency not representative).
 * BENCH_INFO_ONLY=1 (CI, runner far from staging): those misses become `::warning::` + status "over limit (info)",
 * exit 0; still exit 1 when an endpoint got no successful request (bench could not run) or on script errors.
 */
import budget from "../perf/api-budget.json";

const BASE = (process.env.BENCH_URL ?? "http://localhost:8787").replace(
	/\/+$/,
	"",
);
const CLIENTS = Number(process.env.BENCH_CLIENTS ?? 10);
const ITERATIONS = Number(process.env.BENCH_ITERATIONS ?? 30);
const DELAY_MS = Number(process.env.BENCH_DELAY_MS ?? 0);
const INFO_ONLY = process.env.BENCH_INFO_ONLY === "1";
const EMAIL = "admin@example.com";
const PASSWORD = process.env.E2E_ADMIN_PASSWORD || "passwordrahasia";
const PREFIX = "E2E-";

// The run writes data (orders, a product): only local or staging, never production.
const { hostname } = new URL(BASE);
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
const isStaging =
	hostname.startsWith("staging-") && hostname.endsWith(".lokakas.id");
if (!isLocal && !isStaging) {
	console.error(
		`Refusing BENCH_URL=${BASE}: benchmark writes test data, only localhost or a staging-*.lokakas.id host is allowed.`,
	);
	process.exit(2);
}
if (!(CLIENTS > 0 && ITERATIONS > 0 && DELAY_MS >= 0)) {
	console.error(
		"BENCH_CLIENTS and BENCH_ITERATIONS must be positive numbers, BENCH_DELAY_MS >= 0",
	);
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
			// Staging TURNSTILE_SECRET is the always-pass test secret (docs/security.md); local ignores it.
			"cf-turnstile-response": "XXXX.DUMMY.TOKEN.XXXX",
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
// Sequential HTTP requests per sample (checkout = POST /orders + POST /orders/:id/pay/manual).
const requestsPerSample: Record<string, number> = { [CHECKOUT]: 2 };
// ms holds successful requests only; failures are counted per HTTP status ("network" = no response).
const samples = new Map<string, { ms: number[]; errors: Map<string, number> }>(
	names.map((n) => [n, { ms: [], errors: new Map() }]),
);

async function timed(name: string, run: () => Promise<Response>) {
	const s = samples.get(name);
	if (!s) throw new Error(`unknown endpoint ${name}`);
	const t0 = performance.now();
	let failure: string | undefined;
	try {
		const res = await run();
		if (!res.ok) failure = String(res.status);
	} catch {
		failure = "network";
	}
	if (failure === undefined) s.ms.push(performance.now() - t0);
	else s.errors.set(failure, (s.errors.get(failure) ?? 0) + 1);
}

const day = (offset: number) =>
	new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
const range = `?startDate=${day(30)}&endDate=${day(0)}`;

async function checkout(call: Call, productId: string): Promise<Response> {
	const created = await call(
		"POST",
		"/orders",
		{ type: "take_away", items: [{ productId, quantity: 1 }] },
		{ "Idempotency-Key": crypto.randomUUID() },
	);
	if (!created.ok) return created;
	const id = (await json(created)).data?.id;
	if (!id) throw new Error("order response has no id");
	const paid = await call(
		"POST",
		`/orders/${id}/pay/manual`,
		{ paymentMethodId: 1 },
		{ "Idempotency-Key": crypto.randomUUID() },
	);
	await paid.arrayBuffer();
	return paid;
}

async function client(cookie: string, productId: string) {
	const call = caller(cookie);
	const get = (path: string) => async () => {
		const res = await call("GET", path);
		await res.arrayBuffer();
		return res;
	};
	for (let i = 0; i < ITERATIONS; i++) {
		await timed(PRODUCTS, get("/products"));
		await timed(CHECKOUT, () => checkout(call, productId));
		await timed(SALES, get(`/reports/sales${range}`));
		await timed(DASHBOARD, get(`/reports/dashboard-summary${range}`));
		if (DELAY_MS > 0) await new Promise((r) => setTimeout(r, DELAY_MS));
	}
}

// Nearest-rank percentile on a sorted array.
const pct = (sorted: number[], p: number) =>
	sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;

async function measureRtt(): Promise<number> {
	const ms: number[] = [];
	for (let i = 0; i < 10; i++) {
		const t0 = performance.now();
		const res = await fetch(`${BASE}/healthz`, { headers: baseHeaders });
		await res.arrayBuffer();
		if (!res.ok) throw new Error(`RTT probe failed: HTTP ${res.status}`);
		ms.push(performance.now() - t0);
		if (DELAY_MS > 0) await new Promise((r) => setTimeout(r, DELAY_MS));
	}
	return pct(
		ms.sort((a, b) => a - b),
		50,
	);
}

async function main() {
	// Local: no internet hop, nothing to subtract.
	const rtt = isLocal ? 0 : await measureRtt();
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
		const cleanup = async (what: string, run: () => Promise<Response>) => {
			try {
				const res = await run();
				if (!res.ok)
					console.error(
						`::warning::cleanup ${what} failed: HTTP ${res.status}`,
					);
			} catch (err) {
				console.error(`::warning::cleanup ${what} failed: ${String(err)}`);
			}
		};
		if (openedShift)
			await cleanup("shift end", () => admin("POST", "/shifts/end", {}));
		await cleanup(`product ${PREFIX}bench DELETE`, () =>
			admin("DELETE", `/products/${productId}`),
		);
	}

	let failed = false;
	let rateLimited = false;
	let noData = false;
	const rows: string[] = [];
	const breakdown: string[] = [];
	for (const name of names) {
		const s = samples.get(name);
		if (!s) continue;
		const sorted = [...s.ms].sort((a, b) => a - b);
		const p95 = pct(sorted, 95);
		const limit = budget.p95Ms[name as keyof typeof budget.p95Ms];
		const errors = [...s.errors.values()].reduce((a, b) => a + b, 0);
		const errRate = (errors / (s.ms.length + errors)) * 100;
		const net = Math.max(0, p95 - rtt * (requestsPerSample[name] ?? 1));
		const bad = net > limit || errRate > budget.maxErrorRate;
		failed ||= bad;
		noData ||= s.ms.length === 0;
		if (bad && INFO_ONLY) {
			console.error(
				`::warning::${name}: net p95 ${net.toFixed(0)} ms (raw ${p95.toFixed(0)}) vs limit ${limit} ms, errors ${errRate.toFixed(1)}% (informational)`,
			);
		}
		rateLimited ||= s.errors.has("429");
		rows.push(
			`| ${name} | ${s.ms.length} | ${pct(sorted, 50).toFixed(0)} | ${p95.toFixed(0)} | ${net.toFixed(0)} | ${pct(sorted, 99).toFixed(0)} | ${(s.ms.length / elapsed).toFixed(1)} | ${errRate.toFixed(1)}% (${errors}) | ${limit} | ${bad ? (INFO_ONLY ? (errors > 0 ? "errors (info)" : "over limit (info)") : "FAIL") : "ok"} |`,
		);
		if (errors > 0) {
			const parts = [...s.errors].map(([k, n]) =>
				k === "network" ? `network x${n}` : `${k}x${n}`,
			);
			breakdown.push(`- ${name} errors: ${parts.join(", ")}`);
		}
	}
	console.log(
		`Benchmark API: ${BASE}, ${CLIENTS} clients x ${ITERATIONS} iterations, delay ${DELAY_MS} ms, ${elapsed.toFixed(1)} s\n`,
	);
	console.log(
		"| Endpoint | Requests (ok) | p50 (ms) | p95 raw (ms) | net p95 (ms) | p99 (ms) | Throughput (ok req/s) | Errors | net p95 limit (ms) | Status |",
	);
	console.log("|---|---:|---:|---:|---:|---:|---:|---:|---:|---|");
	console.log(
		`| RTT (p50, 10x GET /healthz) | ${isLocal ? 0 : 10} | ${isLocal ? "n/a (local)" : rtt.toFixed(0)} | - | - | - | - | - | - | info |`,
	);
	console.log(rows.join("\n"));
	if (breakdown.length) console.log(`\n${breakdown.join("\n")}`);
	console.log(
		`\nRTT = ${rtt.toFixed(0)} ms. Net p95 = raw p95 - RTT x sequential requests (checkout 2, others 1); the limit applies to net p95.${INFO_ONLY ? " Informational only: the runner is far from Asia staging, numbers are for trend; release decisions use the local Asia bench." : ""} Percentiles use successful requests only.`,
	);
	if (rateLimited) {
		console.error(
			"\nWARNING: run was rate-limited (HTTP 429). Latency is not representative. Lower BENCH_CLIENTS or set BENCH_DELAY_MS (e.g. BENCH_CLIENTS=2 BENCH_DELAY_MS=1000), or raise the staging limit.",
		);
	}
	if (INFO_ONLY) {
		if (rateLimited)
			console.error(
				"::warning::run was rate-limited (HTTP 429), informational",
			);
		if (noData) process.exit(1);
		return;
	}
	if (failed || rateLimited) process.exit(1);
}

main().catch((err) => {
	console.error(String(err));
	process.exit(1);
});

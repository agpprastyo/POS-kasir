// Minimal fetch client with the slice of axios the app used (replaces it: ~14 KB gzip).
// ponytail: no default timeout (callers pass `signal`), upload progress, retries or XSRF cookie; add when a caller needs one.
export type HttpResponse<T> = {
	status: number;
	data: T;
	headers: Record<string, string>;
};

export class HttpError<T = unknown> extends Error {
	response?: HttpResponse<T>;
	config: { url?: string };
	constructor(
		message: string,
		response?: HttpResponse<T>,
		config: { url?: string } = {},
	) {
		super(message);
		this.name = "HttpError";
		this.response = response;
		this.config = config;
	}
}

export type Cfg = {
	params?: Record<string, unknown>;
	headers?: Record<string, string>;
	signal?: AbortSignal;
};

// biome-ignore lint/suspicious/noExplicitAny: response bodies are untyped, like axios' default
export type Http = ReturnType<typeof createHttp<any>>;

export function createHttp<D>(
	baseURL: string,
	onError?: (error: HttpError) => void,
) {
	const base = baseURL.replace(/\/+$/, "");
	async function send<T = D>(
		method: string,
		url: string,
		body?: unknown,
		cfg?: Cfg,
	): Promise<{ data: T } & HttpResponse<T>> {
		const qs = new URLSearchParams();
		for (const [k, v] of Object.entries(cfg?.params ?? {}))
			if (v != null) qs.append(k, String(v));
		const headers: Record<string, string> = {
			Accept: "application/json, text/plain, */*",
			...cfg?.headers,
		};
		let payload: BodyInit | undefined;
		if (body instanceof FormData) payload = body;
		else if (body !== undefined) {
			headers["Content-Type"] ??= "application/json";
			payload = JSON.stringify(body);
		}
		const fail = (e: HttpError): never => {
			onError?.(e);
			throw e;
		};
		let res: Response;
		try {
			res = await fetch(
				`${base}/${url.replace(/^\/+/, "")}${qs.size ? `?${qs}` : ""}`,
				{
					method,
					headers,
					body: payload,
					credentials: "include",
					signal: cfg?.signal,
				},
			);
		} catch {
			return fail(new HttpError("Network Error", undefined, { url }));
		}
		const text = await res.text();
		let data: unknown = text;
		try {
			data = JSON.parse(text);
		} catch {
			// not JSON: keep the raw text, as axios does
		}
		const out = {
			status: res.status,
			data: data as T,
			headers: Object.fromEntries(res.headers),
		};
		return res.ok
			? out
			: fail(
					new HttpError(`Request failed with status code ${res.status}`, out, {
						url,
					}),
				);
	}
	return {
		get: <T = D>(url: string, cfg?: Cfg) => send<T>("GET", url, undefined, cfg),
		delete: <T = D>(url: string, cfg?: Cfg) =>
			send<T>("DELETE", url, undefined, cfg),
		post: <T = D>(url: string, body?: unknown, cfg?: Cfg) =>
			send<T>("POST", url, body, cfg),
		put: <T = D>(url: string, body?: unknown, cfg?: Cfg) =>
			send<T>("PUT", url, body, cfg),
		patch: <T = D>(url: string, body?: unknown, cfg?: Cfg) =>
			send<T>("PATCH", url, body, cfg),
	};
}

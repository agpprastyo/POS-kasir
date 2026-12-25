export function benchTarget(base: string) {
	const { protocol, hostname } = new URL(base);
	const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
	const isStaging =
		hostname.startsWith("staging-") && hostname.endsWith(".lokakas.id");
	// staging-api.lokakas.id -> staging-app.lokakas.id (the web origin better-auth trusts)
	const origin = isLocal
		? "http://localhost:5173"
		: `${protocol}//${hostname.replace(/^staging-api(?=\.)/, "staging-app")}`;
	return { isLocal, allowed: isLocal || isStaging, origin };
}

import { decryptSecret } from "./secrets";

export type ResolvedMidtransSettings = {
	serverKey?: string;
	decryptionFailed: boolean;
	isProduction: boolean;
};

/** Resolve workspace settings with the same DB-first precedence as settings GET. */
export async function resolveMidtransSettings(
	storedValue: string | undefined,
	envServerKey: string | undefined,
	encryptionSecret: string | undefined,
	envIsProduction: string | undefined,
): Promise<ResolvedMidtransSettings> {
	let serverKeyEnc: unknown;
	let storedIsProduction: unknown;
	if (storedValue) {
		let parsed: { serverKeyEnc?: unknown; isProduction?: unknown };
		try {
			parsed = JSON.parse(storedValue) as {
				serverKeyEnc?: unknown;
				isProduction?: unknown;
			};
		} catch {
			return {
				decryptionFailed: true,
				isProduction: envIsProduction === "true",
			};
		}
		serverKeyEnc = parsed.serverKeyEnc;
		storedIsProduction = parsed.isProduction;
	}

	const isProduction =
		typeof storedIsProduction === "boolean"
			? storedIsProduction
			: envIsProduction === "true";

	if (typeof serverKeyEnc === "string" && serverKeyEnc.length > 0) {
		if (!encryptionSecret) return { decryptionFailed: true, isProduction };
		try {
			return {
				serverKey: await decryptSecret(serverKeyEnc, encryptionSecret),
				decryptionFailed: false,
				isProduction,
			};
		} catch {
			return { decryptionFailed: true, isProduction };
		}
	}

	return {
		...(envServerKey ? { serverKey: envServerKey } : {}),
		decryptionFailed: false,
		isProduction,
	};
}

export function midtransSnapUrl(isProduction: boolean): string {
	return isProduction
		? "https://app.midtrans.com/snap/v1/transactions"
		: "https://app.sandbox.midtrans.com/snap/v1/transactions";
}

export async function midtransNotificationSignature(
	orderId: string,
	statusCode: string,
	grossAmount: string,
	serverKey: string,
): Promise<string> {
	const data = new TextEncoder().encode(
		`${orderId}${statusCode}${grossAmount}${serverKey}`,
	);
	const hash = await crypto.subtle.digest("SHA-512", data);
	return Array.from(new Uint8Array(hash))
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

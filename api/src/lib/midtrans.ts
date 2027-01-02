import { decryptSecret } from "./secrets";

/** Resolve the workspace Midtrans key using the same DB-first precedence as settings. */
export async function resolveMidtransServerKey(
	storedValue: string | undefined,
	envServerKey: string | undefined,
	encryptionSecret: string | undefined,
): Promise<string | undefined> {
	let serverKeyEnc: unknown;
	if (storedValue) {
		try {
			serverKeyEnc = (JSON.parse(storedValue) as { serverKeyEnc?: unknown })
				.serverKeyEnc;
		} catch {
			serverKeyEnc = undefined;
		}
	}

	if (typeof serverKeyEnc === "string" && serverKeyEnc.length > 0) {
		if (!encryptionSecret) return undefined;
		try {
			return await decryptSecret(serverKeyEnc, encryptionSecret);
		} catch {
			return undefined;
		}
	}

	return envServerKey || undefined;
}

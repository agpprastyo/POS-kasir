import { describe, expect, it } from "vitest";
import { resolveMidtransServerKey } from "../src/lib/midtrans";
import { encryptSecret } from "../src/lib/secrets";

describe("resolveMidtransServerKey", () => {
	const encryptionSecret = "test-encryption-secret";

	it("uses a decrypted workspace DB key before the environment key", async () => {
		const serverKeyEnc = await encryptSecret("db-server-key", encryptionSecret);

		expect(
			await resolveMidtransServerKey(
				JSON.stringify({ serverKeyEnc }),
				"env-server-key",
				encryptionSecret,
			),
		).toBe("db-server-key");
	});

	it("falls back to the environment key when no DB key is set", async () => {
		expect(
			await resolveMidtransServerKey(
				JSON.stringify({ isProduction: false }),
				"env-server-key",
				encryptionSecret,
			),
		).toBe("env-server-key");
	});

	it("returns no key when both sources are missing", async () => {
		expect(
			await resolveMidtransServerKey(undefined, undefined, encryptionSecret),
		).toBeUndefined();
	});
});

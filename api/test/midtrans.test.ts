import { describe, expect, it } from "vitest";
import {
	midtransNotificationSignature,
	midtransSnapUrl,
	resolveMidtransSettings,
} from "../src/lib/midtrans";
import { encryptSecret } from "../src/lib/secrets";

describe("Midtrans workspace settings", () => {
	const encryptionSecret = "test-encryption-secret";

	it("uses a decrypted workspace DB key before the environment key", async () => {
		const serverKeyEnc = await encryptSecret("db-server-key", encryptionSecret);

		expect(
			(
				await resolveMidtransSettings(
					JSON.stringify({ serverKeyEnc }),
					"env-server-key",
					encryptionSecret,
					"false",
				)
			).serverKey,
		).toBe("db-server-key");
	});

	it("falls back to the environment key when no DB key is set", async () => {
		expect(
			(
				await resolveMidtransSettings(
					JSON.stringify({ isProduction: false }),
					"env-server-key",
					encryptionSecret,
					"true",
				)
			).serverKey,
		).toBe("env-server-key");
	});

	it("returns no key when both sources are missing", async () => {
		const settings = await resolveMidtransSettings(
			undefined,
			undefined,
			encryptionSecret,
			undefined,
		);
		expect(settings).toMatchObject({
			decryptionFailed: false,
			isProduction: false,
		});
		expect(settings.serverKey).toBeUndefined();
	});

	it("uses DB production mode for the Snap URL and env mode when absent", async () => {
		const storedProduction = await resolveMidtransSettings(
			JSON.stringify({ isProduction: true }),
			undefined,
			undefined,
			"false",
		);
		const envProduction = await resolveMidtransSettings(
			undefined,
			undefined,
			undefined,
			"true",
		);

		expect(midtransSnapUrl(storedProduction.isProduction)).toBe(
			"https://app.midtrans.com/snap/v1/transactions",
		);
		expect(midtransSnapUrl(envProduction.isProduction)).toBe(
			"https://app.midtrans.com/snap/v1/transactions",
		);
		expect(
			midtransSnapUrl(
				(
					await resolveMidtransSettings(
						JSON.stringify({ isProduction: false }),
						undefined,
						undefined,
						"true",
					)
				).isProduction,
			),
		).toBe("https://app.sandbox.midtrans.com/snap/v1/transactions");
	});

	it("validates a webhook signature with the decrypted workspace DB key", async () => {
		const serverKeyEnc = await encryptSecret(
			"webhook-db-key",
			encryptionSecret,
		);
		const settings = await resolveMidtransSettings(
			JSON.stringify({ serverKeyEnc }),
			"wrong-env-key",
			encryptionSecret,
			undefined,
		);
		const signature = await midtransNotificationSignature(
			"ORD-123",
			"200",
			"10000.00",
			settings.serverKey as string,
		);
		const expectedData = new TextEncoder().encode(
			"ORD-12320010000.00webhook-db-key",
		);
		const expectedHash = await crypto.subtle.digest("SHA-512", expectedData);
		const expectedSignature = Array.from(new Uint8Array(expectedHash))
			.map((byte) => byte.toString(16).padStart(2, "0"))
			.join("");

		expect(signature).toBe(expectedSignature);
	});

	it("reports a decryption failure without returning plaintext or falling back", async () => {
		const settings = await resolveMidtransSettings(
			JSON.stringify({ serverKeyEnc: "enc:v1:invalid" }),
			"env-server-key",
			encryptionSecret,
			undefined,
		);

		expect(settings).toMatchObject({ decryptionFailed: true });
		expect(settings.serverKey).toBeUndefined();
	});
});

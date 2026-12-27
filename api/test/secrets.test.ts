import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "../src/lib/secrets";

const SECRET = "test-better-auth-secret-32-chars-minimum!!";

describe("secrets encryption (#130)", () => {
	it("round-trips plaintext with AES-GCM and prefixes output", async () => {
		const cipher = await encryptSecret("test-gateway-key-value", SECRET);
		expect(cipher.startsWith("enc:v1:")).toBe(true);
		expect(cipher).not.toContain("test-gateway-key-value");
		expect(await decryptSecret(cipher, SECRET)).toBe("test-gateway-key-value");
	});

	it("uses a fresh IV on every encryption", async () => {
		const a = await encryptSecret("same-value", SECRET);
		const b = await encryptSecret("same-value", SECRET);
		expect(a).not.toBe(b);
	});

	it("fails to decrypt with a different secret (rotation)", async () => {
		const cipher = await encryptSecret("my-secret", SECRET);
		await expect(decryptSecret(cipher, "other-secret")).rejects.toThrow();
	});

	it("rejects malformed ciphertext", async () => {
		await expect(decryptSecret("not-encrypted", SECRET)).rejects.toThrow();
		await expect(decryptSecret("enc:v1:AAAA", SECRET)).rejects.toThrow();
	});
});

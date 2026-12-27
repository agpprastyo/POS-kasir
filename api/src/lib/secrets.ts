// Encrypted settings secrets (AES-256-GCM via Web Crypto API, key derived from BETTER_AUTH_SECRET via HKDF).
// Rotating BETTER_AUTH_SECRET invalidates stored ciphertexts; they must be re-entered in Settings.

const HKDF_INFO = new TextEncoder().encode("lokakas-settings-secrets-v1");
const HKDF_SALT = new Uint8Array(32); // fixed salt; HKDF relies on high-entropy IKM (BETTER_AUTH_SECRET)
const IV_LENGTH = 12;
const PREFIX = "enc:v1:";

function toBase64(bytes: Uint8Array): string {
	let bin = "";
	for (const byte of bytes) {
		bin += String.fromCharCode(byte);
	}
	return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
	const bin = atob(b64);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) {
		out[i] = bin.charCodeAt(i);
	}
	return out;
}

async function deriveKey(secret: string): Promise<CryptoKey> {
	if (!secret) throw new Error("Encryption secret is empty");
	const keyMaterial = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(secret),
		"HKDF",
		false,
		["deriveKey"],
	);
	return crypto.subtle.deriveKey(
		{
			name: "HKDF",
			hash: "SHA-256",
			salt: HKDF_SALT,
			info: HKDF_INFO,
		},
		keyMaterial,
		{ name: "AES-GCM", length: 256 },
		false,
		["encrypt", "decrypt"],
	);
}

export async function encryptSecret(
	plaintext: string,
	secret: string,
): Promise<string> {
	const key = await deriveKey(secret);
	const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
	const cipher = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv },
		key,
		new TextEncoder().encode(plaintext),
	);
	const combined = new Uint8Array(iv.length + cipher.byteLength);
	combined.set(iv, 0);
	combined.set(new Uint8Array(cipher), iv.length);
	return PREFIX + toBase64(combined);
}

export async function decryptSecret(
	encoded: string,
	secret: string,
): Promise<string> {
	if (!encoded.startsWith(PREFIX)) {
		throw new Error("Invalid secret ciphertext prefix");
	}
	const combined = fromBase64(encoded.slice(PREFIX.length));
	if (combined.length <= IV_LENGTH) {
		throw new Error("Invalid secret ciphertext length");
	}
	const iv = combined.slice(0, IV_LENGTH);
	const data = combined.slice(IV_LENGTH);
	const key = await deriveKey(secret);
	const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
	return new TextDecoder().decode(plain);
}

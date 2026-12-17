// Backup file framing (v1), all integers big-endian:
//   "LKB1" (4) | iterations per round u32 (4) | rounds u8 (1) | salt (16) | iv (12) | AES-256-GCM ciphertext + 16-byte tag
// The first 37 bytes (everything before the ciphertext) are the GCM additional data, so edited parameters fail authentication.
// Key: PBKDF2-HMAC-SHA256 chained `rounds` times (round 1 password = passphrase, round n+1 password = round n output, same salt).
// Workers reject more than 100k iterations per PBKDF2 call, so the 600k total (OWASP) comes from 6 chained rounds of 100k.
// Decrypt offline: `node scripts/decrypt-backup.mjs` (imports this file).

const MAGIC = [0x4c, 0x4b, 0x42, 0x31];
const SALT_LEN = 16;
const IV_LEN = 12;
const HEADER_LEN = 4 + 4 + 1 + SALT_LEN + IV_LEN;
export const PBKDF2_ITERATIONS = 100_000;
export const PBKDF2_ROUNDS = 6;
export const MIN_PASSPHRASE_LENGTH = 16;

async function deriveKey(
	passphrase: string,
	salt: Uint8Array,
	iterations: number,
	rounds: number,
	usage: "encrypt" | "decrypt",
): Promise<CryptoKey> {
	let secret = new TextEncoder().encode(passphrase);
	for (let i = 0; i < rounds; i++) {
		const base = await crypto.subtle.importKey("raw", secret, "PBKDF2", false, [
			"deriveBits",
		]);
		secret = new Uint8Array(
			await crypto.subtle.deriveBits(
				{ name: "PBKDF2", hash: "SHA-256", salt, iterations },
				base,
				256,
			),
		);
	}
	return crypto.subtle.importKey("raw", secret, "AES-GCM", false, [usage]);
}

/** Encrypt before storage. Throws (no plaintext fallback) when the passphrase is missing or too short. */
export async function encryptBackup(
	plain: ArrayBuffer | Uint8Array,
	passphrase: string | undefined,
): Promise<Uint8Array> {
	if (!passphrase || passphrase.length < MIN_PASSPHRASE_LENGTH) {
		throw new Error(
			`BACKUP_PASSPHRASE secret is missing or shorter than ${MIN_PASSPHRASE_LENGTH} characters`,
		);
	}
	const header = new Uint8Array(HEADER_LEN);
	header.set(MAGIC, 0);
	new DataView(header.buffer).setUint32(4, PBKDF2_ITERATIONS);
	header[8] = PBKDF2_ROUNDS;
	const salt = crypto.getRandomValues(header.subarray(9, 9 + SALT_LEN));
	const iv = crypto.getRandomValues(header.subarray(9 + SALT_LEN, HEADER_LEN));
	const key = await deriveKey(
		passphrase,
		salt,
		PBKDF2_ITERATIONS,
		PBKDF2_ROUNDS,
		"encrypt",
	);
	const body = new Uint8Array(
		await crypto.subtle.encrypt(
			{ name: "AES-GCM", iv, additionalData: header },
			key,
			plain,
		),
	);
	const out = new Uint8Array(HEADER_LEN + body.byteLength);
	out.set(header, 0);
	out.set(body, HEADER_LEN);
	return out;
}

export async function decryptBackup(
	blob: Uint8Array,
	passphrase: string,
): Promise<Uint8Array> {
	if (
		blob.byteLength < HEADER_LEN + 16 ||
		MAGIC.some((b, i) => blob[i] !== b)
	) {
		throw new Error("Not a LokaKas encrypted backup (bad header)");
	}
	const header = new Uint8Array(blob.subarray(0, HEADER_LEN)); // copy: Buffer.slice is a view
	const iterations = new DataView(header.buffer).getUint32(4);
	const rounds = header[8] as number;
	if (iterations < 1 || rounds < 1) throw new Error("Corrupt backup header");
	const key = await deriveKey(
		passphrase,
		header.subarray(9, 9 + SALT_LEN),
		iterations,
		rounds,
		"decrypt",
	);
	try {
		return new Uint8Array(
			await crypto.subtle.decrypt(
				{
					name: "AES-GCM",
					iv: header.subarray(9 + SALT_LEN, HEADER_LEN),
					additionalData: header,
				},
				key,
				blob.subarray(HEADER_LEN),
			),
		);
	} catch {
		throw new Error("Decryption failed: wrong passphrase or corrupted file");
	}
}

// Usage: BACKUP_PASSPHRASE=... node scripts/decrypt-backup.mjs <file.sql.gz.enc> <out.sql>
// Needs Node >= 22.18 (runs the shared .ts module directly). See docs/backup-restore.md.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decryptBackup } from "../api/src/lib/backupCrypto.ts";

const [input, output] = process.argv.slice(2);
const passphrase = process.env.BACKUP_PASSPHRASE;
if (!input || !output || !passphrase) {
	console.error(
		"Usage: BACKUP_PASSPHRASE=... node scripts/decrypt-backup.mjs <file.sql.gz.enc> <out.sql>",
	);
	process.exit(2);
}
try {
	const gz = await decryptBackup(readFileSync(input), passphrase);
	writeFileSync(output, gunzipSync(gz));
} catch (err) {
	console.error(err instanceof Error ? err.message : String(err));
	process.exit(1);
}

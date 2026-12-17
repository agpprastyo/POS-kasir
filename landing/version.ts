import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Last v0.* tag (v1.x tags are ignored); falls back to package.json on shallow clones or no git.
export function appVersion(): string {
	try {
		const tag = execSync('git describe --tags --abbrev=0 --match "v0.*"', {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
		if (tag) return tag;
	} catch {}
	const pkg = JSON.parse(
		readFileSync(new URL("./package.json", import.meta.url), "utf8"),
	);
	return `v${pkg.version}`;
}

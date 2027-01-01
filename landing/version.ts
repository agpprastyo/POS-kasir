import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Tagged builds use their exact v0.* tag; staging builds use the latest available release tag.
export function resolveAppVersion(
	exactTag: string | undefined,
	latestTag: string | undefined,
	pkgVersion: string,
): string {
	if (exactTag) return exactTag;
	if (latestTag) return latestTag;
	return `v${pkgVersion}`;
}

export function appVersion(): string {
	let exactTag: string | undefined;
	let latestTag: string | undefined;
	try {
		exactTag = execSync(
			'git describe --tags --exact-match --match "v0.*" HEAD',
			{
				encoding: "utf8",
				stdio: ["ignore", "pipe", "ignore"],
			},
		).trim();
	} catch {}
	try {
		latestTag = execSync('git tag --list "v0.*" --sort=-version:refname', {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		})
			.trim()
			.split("\n")[0];
	} catch {}
	const pkg = JSON.parse(
		readFileSync(new URL("./package.json", import.meta.url), "utf8"),
	);
	return resolveAppVersion(exactTag, latestTag, pkg.version);
}

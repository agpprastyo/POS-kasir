import { DEFAULT_WORKSPACE_ID } from "./db";

const ALLOWED_IMAGE_TYPES = new Set([
	"image/jpeg",
	"image/png",
	"image/webp",
	"image/gif",
]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

export function validateImageUpload(file: File): string | null {
	if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
		return "Invalid file type. Allowed: JPEG, PNG, WebP, GIF";
	}
	if (file.size > MAX_IMAGE_BYTES) {
		return "File too large. Maximum size is 5MB";
	}
	return null;
}

/** `default` keeps the pre-workspace key (old objects stay readable, URLs unchanged); other workspaces live under `workspaces/<id>/`. */
export const assetKey = (workspaceId: string | undefined, key: string) => {
	if (!workspaceId) throw new Error("workspaceId not set on request context");
	return workspaceId === DEFAULT_WORKSPACE_ID
		? key
		: `workspaces/${workspaceId}/${key}`;
};

/** Stores `key` in the workspace's namespace; returns the stored (full) key and its public URL. */
export async function uploadAsset(
	r2: R2Bucket,
	workspaceId: string | undefined,
	key: string,
	body: ArrayBuffer | ReadableStream,
	contentType: string,
): Promise<{ key: string; url: string }> {
	const full = assetKey(workspaceId, key);
	await r2.put(full, body, {
		httpMetadata: { contentType },
	});
	return { key: full, url: `/api/v1/assets/${full}` };
}

export async function getAsset(
	r2: R2Bucket,
	key: string,
): Promise<R2ObjectBody | null> {
	return r2.get(key);
}

export async function deleteAsset(r2: R2Bucket, key: string): Promise<void> {
	await r2.delete(key);
}

/** Private key for generated report exports (`exports/` is excluded from `PUBLIC_ASSET_PREFIXES`). */
export const reportExportKey = (
	workspaceId: string | undefined,
	filename: string,
) => {
	const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
	return assetKey(workspaceId, `exports/${safe}`);
};

export async function putReportExport(
	r2: R2Bucket,
	workspaceId: string | undefined,
	filename: string,
	body: string | ArrayBuffer | ReadableStream,
	contentType: string,
): Promise<{ key: string }> {
	const key = reportExportKey(workspaceId, filename);
	await r2.put(key, body, {
		httpMetadata: {
			contentType,
			contentDisposition: `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
		},
	});
	return { key };
}

export async function getReportExport(
	r2: R2Bucket,
	workspaceId: string | undefined,
	filename: string,
): Promise<R2ObjectBody | null> {
	return r2.get(reportExportKey(workspaceId, filename));
}

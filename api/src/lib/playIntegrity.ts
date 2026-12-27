const PLAY_INTEGRITY_TIMEOUT_MS = 3000;

export interface PlayIntegrityConfig {
	packageName: string;
	accessToken: string;
	expectedNonce?: string;
}

interface PlayIntegrityPayload {
	tokenPayloadExternal?: {
		requestDetails?: {
			requestPackageName?: string;
			nonce?: string;
		};
		appIntegrity?: {
			appRecognitionVerdict?: string;
		};
		deviceIntegrity?: {
			deviceRecognitionVerdict?: string[];
		};
	};
}

export function isValidPlayIntegrityPayload(
	body: PlayIntegrityPayload,
	config: Pick<PlayIntegrityConfig, "packageName" | "expectedNonce">,
): boolean {
	const payload = body.tokenPayloadExternal;
	if (!payload) return false;

	if (payload.requestDetails?.requestPackageName !== config.packageName) {
		return false;
	}
	if (
		config.expectedNonce !== undefined &&
		payload.requestDetails?.nonce !== config.expectedNonce
	) {
		return false;
	}
	if (payload.appIntegrity?.appRecognitionVerdict !== "PLAY_RECOGNIZED") {
		return false;
	}
	const deviceVerdicts = payload.deviceIntegrity?.deviceRecognitionVerdict;
	if (!Array.isArray(deviceVerdicts)) return false;
	return (
		deviceVerdicts.includes("MEETS_DEVICE_INTEGRITY") ||
		deviceVerdicts.includes("MEETS_STRONG_INTEGRITY")
	);
}

/**
 * Verifies an Android Play Integrity token via Google's decodeIntegrityToken API.
 * Fails closed on network errors, non-2xx responses, or missing verdicts.
 */
export async function verifyPlayIntegrity(
	token: string,
	config: PlayIntegrityConfig,
	fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
	if (!token || !config.packageName || !config.accessToken) return false;
	const url = `https://playintegrity.googleapis.com/v1/${encodeURIComponent(config.packageName)}:decodeIntegrityToken`;
	try {
		const res = await fetchImpl(url, {
			method: "POST",
			headers: {
				authorization: `Bearer ${config.accessToken}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({ integrity_token: token }),
			signal: AbortSignal.timeout(PLAY_INTEGRITY_TIMEOUT_MS),
		});
		if (!res.ok) return false;
		const body = (await res.json()) as PlayIntegrityPayload;
		return isValidPlayIntegrityPayload(body, config);
	} catch (err) {
		console.error("playIntegrity: verification failed, rejecting request", err);
		return false;
	}
}

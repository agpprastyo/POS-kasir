import { describe, expect, it, vi } from "vitest";
import {
	isValidPlayIntegrityPayload,
	verifyPlayIntegrity,
} from "../src/lib/playIntegrity";

const PKG = "com.agprastyo.lokakas";

function validPayload(nonce = "abc123") {
	return {
		tokenPayloadExternal: {
			requestDetails: {
				requestPackageName: PKG,
				nonce,
			},
			appIntegrity: {
				appRecognitionVerdict: "PLAY_RECOGNIZED",
			},
			deviceIntegrity: {
				deviceRecognitionVerdict: ["MEETS_DEVICE_INTEGRITY"],
			},
		},
	};
}

describe("playIntegrity", () => {
	it("accepts PLAY_RECOGNIZED with MEETS_DEVICE_INTEGRITY", () => {
		expect(
			isValidPlayIntegrityPayload(validPayload("n1"), {
				packageName: PKG,
				expectedNonce: "n1",
			}),
		).toBe(true);
	});

	it("accepts MEETS_STRONG_INTEGRITY", () => {
		const payload = validPayload();
		payload.tokenPayloadExternal.deviceIntegrity.deviceRecognitionVerdict = [
			"MEETS_STRONG_INTEGRITY",
		];
		expect(isValidPlayIntegrityPayload(payload, { packageName: PKG })).toBe(
			true,
		);
	});

	it("rejects mismatched package name", () => {
		expect(
			isValidPlayIntegrityPayload(validPayload(), {
				packageName: "com.example.other",
			}),
		).toBe(false);
	});

	it("rejects mismatched nonce", () => {
		expect(
			isValidPlayIntegrityPayload(validPayload("n1"), {
				packageName: PKG,
				expectedNonce: "n2",
			}),
		).toBe(false);
	});

	it("rejects unrecognized app or weak device verdict", () => {
		const badApp = validPayload();
		badApp.tokenPayloadExternal.appIntegrity.appRecognitionVerdict =
			"UNRECOGNIZED_VERSION";
		expect(isValidPlayIntegrityPayload(badApp, { packageName: PKG })).toBe(
			false,
		);

		const badDevice = validPayload();
		badDevice.tokenPayloadExternal.deviceIntegrity.deviceRecognitionVerdict = [
			"MEETS_BASIC_INTEGRITY",
		];
		expect(isValidPlayIntegrityPayload(badDevice, { packageName: PKG })).toBe(
			false,
		);
	});

	it("fails closed when Google API returns non-2xx or throws", async () => {
		const failFetch = vi.fn(async () => new Response("err", { status: 403 }));
		expect(
			await verifyPlayIntegrity(
				"tok",
				{ packageName: PKG, accessToken: "oauth-token" },
				failFetch as unknown as typeof fetch,
			),
		).toBe(false);

		const okFetch = vi.fn(
			async () =>
				new Response(JSON.stringify(validPayload("n1")), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		expect(
			await verifyPlayIntegrity(
				"tok",
				{ packageName: PKG, accessToken: "oauth-token", expectedNonce: "n1" },
				okFetch as unknown as typeof fetch,
			),
		).toBe(true);
	});
});

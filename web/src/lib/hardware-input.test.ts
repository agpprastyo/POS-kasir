import { describe, expect, it, vi } from "vitest";
import { createHidScannerHandler, parseScaleWeight } from "./hardware-input";

describe("parseScaleWeight", () => {
	it("parses kg and g serial lines", () => {
		expect(parseScaleWeight("ST,GS,+0001.250kg")).toEqual({
			value: 1.25,
			unit: "kg",
			grams: 1250,
		});
		expect(parseScaleWeight("500 g")).toEqual({
			value: 500,
			unit: "g",
			grams: 500,
		});
	});

	it("returns null for empty, unstable, or invalid lines", () => {
		expect(parseScaleWeight("")).toBeNull();
		expect(parseScaleWeight("US,GS,+0001.000kg")).toBeNull();
		expect(parseScaleWeight("NO WEIGHT")).toBeNull();
		expect(parseScaleWeight("-1.0 kg")).toBeNull();
	});
});

describe("createHidScannerHandler", () => {
	it("emits scanned barcode on rapid keystrokes followed by Enter", () => {
		const onScan = vi.fn();
		const scanner = createHidScannerHandler({ onScan, maxIntervalMs: 50 });
		const code = "89912345";
		let ts = 1000;
		for (const ch of code) {
			scanner.handleKeyDown({ key: ch, timeStamp: ts });
			ts += 10;
		}
		scanner.handleKeyDown({ key: "Enter", timeStamp: ts });
		expect(onScan).toHaveBeenCalledWith("89912345");
	});

	it("ignores slow human typing and short buffers", () => {
		const onScan = vi.fn();
		const scanner = createHidScannerHandler({ onScan, maxIntervalMs: 50 });
		scanner.handleKeyDown({ key: "1", timeStamp: 1000 });
		scanner.handleKeyDown({ key: "2", timeStamp: 1200 });
		scanner.handleKeyDown({ key: "Enter", timeStamp: 1300 });
		expect(onScan).not.toHaveBeenCalled();
	});
});

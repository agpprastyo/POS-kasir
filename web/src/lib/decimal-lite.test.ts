import { expect, it, vi } from "vitest";

// ES6 build, inlined by vitest.config.ts so the doMock below reaches its decimal.js-light import.
const load = async () =>
	// @ts-expect-error recharts ships no types for its es6 internals
	(await import("recharts/es6/util/scale/getNiceTickValues.js"))
		.getNiceTickValues as (
		d: [number, number],
		n?: number,
		dec?: boolean,
		mode?: string,
	) => number[];

it("recharts tick values match with the decimal.js-light stand-in", async () => {
	const real = await load();
	vi.resetModules();
	vi.doMock("decimal.js-light", async () => ({
		default: (await import("./decimal-lite")).default,
	}));
	const lite = await load();
	let seed = 7;
	const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	let n = 0;
	for (let i = 0; i < 2000; i++) {
		const mag = 10 ** Math.floor(rnd() * 12 - 3);
		const a = i % 3 ? 0 : (rnd() - 0.5) * mag;
		const b = a + (0.05 + rnd()) * mag;
		const args = [
			[a, b] as [number, number],
			3 + Math.floor(rnd() * 7),
			i % 4 !== 0,
			i % 5 === 0 ? "snap125" : "auto",
		] as const;
		expect(lite(...args)).toEqual(real(...args));
		n++;
	}
	expect(n).toBe(2000);
});

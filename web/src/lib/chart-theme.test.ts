import { expect, test } from "vitest";
import { mergeOther } from "./chart-theme";

const row = (name: string, n: number) => ({ name, n });

test("mergeOther keeps up to 4 slices as is", () => {
	const rows = [row("a", 1), row("b", 2), row("c", 3), row("d", 4)];
	expect(mergeOther(rows, "n", "name", "Lainnya")).toBe(rows);
});

test("mergeOther merges the smallest beyond 4 into one other slice", () => {
	const rows = [1, 2, 3, 4, 5, 6].map((n) => row(`m${n}`, n));
	expect(mergeOther(rows, "n", "name", "Lainnya")).toEqual([
		row("m6", 6),
		row("m5", 5),
		row("m4", 4),
		row("Lainnya", 6),
	]);
});

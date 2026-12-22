// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readHiddenColumns, useColumnVisibility } from "./useColumnVisibility";

const KEY = "test:columns";
const COLS = ["a", "b", "c"] as const;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("useColumnVisibility", () => {
	// PNTC: LOG-W18
	it("LOG-W18 hide persists across remount, reset restores", () => {
		const { result, unmount } = renderHook(() =>
			useColumnVisibility(KEY, COLS),
		);
		act(() => result.current.toggle("b"));
		expect(result.current.isVisible("b")).toBe(false);
		expect(localStorage.getItem(KEY)).toBe('["b"]');
		unmount();
		const again = renderHook(() => useColumnVisibility(KEY, COLS));
		expect(again.result.current.isVisible("b")).toBe(false);
		act(() => again.result.current.reset());
		expect(again.result.current.visibleCount).toBe(3);
		expect(localStorage.getItem(KEY)).toBeNull();
	});

	// PNTC: LOG-N16
	it("LOG-N16 corrupt storage falls back, unknown keys ignored", () => {
		for (const bad of ["{not json", '"x"', "42", '["a","b","c"]']) {
			localStorage.setItem(KEY, bad);
			expect(readHiddenColumns(KEY, COLS)).toEqual([]);
		}
		localStorage.setItem(KEY, '["bogus","b"]');
		expect(readHiddenColumns(KEY, COLS)).toEqual(["b"]);
	});

	// PNTC: LOG-N16
	it("LOG-N16 last visible column cannot be hidden", () => {
		const { result } = renderHook(() => useColumnVisibility(KEY, COLS));
		act(() => result.current.toggle("a"));
		act(() => result.current.toggle("b"));
		act(() => result.current.toggle("c"));
		expect(result.current.visibleCount).toBe(1);
		expect(result.current.isVisible("c")).toBe(true);
	});
});

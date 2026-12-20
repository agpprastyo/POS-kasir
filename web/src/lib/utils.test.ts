import i18n from "i18next";
import { afterEach, describe, expect, it } from "vitest";
import { loadLocale } from "./i18n";
import { formatDate, formatDateTime, formatTime } from "./utils";

describe("date formatters", () => {
	const d = new Date(2026, 8, 5, 7, 3);
	afterEach(() => i18n.changeLanguage("id"));

	it("formats en", async () => {
		await loadLocale("en");
		await i18n.changeLanguage("en");
		expect(formatDate(d)).toBe("5 Sep 2026");
		expect(formatDateTime(d)).toBe("5 Sep 2026 07:03");
	});
	it("formats id", async () => {
		await i18n.changeLanguage("id");
		expect(formatDate(new Date(2026, 11, 12))).toBe("12 Des 2026");
		expect(formatDateTime(d)).toBe("5 Sep 2026 07:03");
	});
	it("formats time", () => expect(formatTime(d)).toBe("07:03"));
});

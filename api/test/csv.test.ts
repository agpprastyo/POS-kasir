import { describe, expect, it } from "vitest";
import { buildCsv, escapeCsvCell, parseCsv, UTF8_BOM } from "../src/lib/csv";

describe("csv helper (#703)", () => {
	it("escapes commas, quotes, and newlines", () => {
		expect(escapeCsvCell("Kopi Susu")).toBe("Kopi Susu");
		expect(escapeCsvCell('Kopi "Aren", Panas')).toBe('"Kopi ""Aren"", Panas"');
		expect(escapeCsvCell("Baris 1\nBaris 2")).toBe('"Baris 1\nBaris 2"');
		expect(escapeCsvCell(null)).toBe("");
	});

	it("builds CSV with UTF-8 BOM for Excel", () => {
		const out = buildCsv(
			["name", "price"],
			[
				["Es Kopi, Gula Aren", 18000],
				['Teh "Tarik"', 12000],
			],
		);
		expect(out.startsWith(UTF8_BOM)).toBe(true);
		expect(out).toBe(
			`${UTF8_BOM}name,price\r\n"Es Kopi, Gula Aren",18000\r\n"Teh ""Tarik""",12000\r\n`,
		);
	});

	it("parses CSV with BOM, quotes, commas, and CRLF/LF", () => {
		const raw = `${UTF8_BOM}name,category,price\r\n"Kopi, Aren",Minuman,18000\n"Teh ""Manis""",Minuman,10000\r\n\r\n`;
		expect(parseCsv(raw)).toEqual([
			["name", "category", "price"],
			["Kopi, Aren", "Minuman", "18000"],
			['Teh "Manis"', "Minuman", "10000"],
		]);
	});
});

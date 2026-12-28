/** UTF-8 BOM so Microsoft Excel detects UTF-8 encoding automatically. */
export const UTF8_BOM = "\uFEFF";

export function escapeCsvCell(
	value: string | number | boolean | null | undefined,
): string {
	if (value === null || value === undefined) return "";
	const str = String(value);
	if (/[",\r\n]/.test(str)) {
		return `"${str.replace(/"/g, '""')}"`;
	}
	return str;
}

export function buildCsv(
	headers: readonly string[],
	rows: ReadonlyArray<
		ReadonlyArray<string | number | boolean | null | undefined>
	>,
	includeBom = true,
): string {
	const lines = [
		headers.map(escapeCsvCell).join(","),
		...rows.map((row) => row.map(escapeCsvCell).join(",")),
	];
	return `${includeBom ? UTF8_BOM : ""}${lines.join("\r\n")}\r\n`;
}

/**
 * RFC 4180 CSV parser supporting UTF-8 BOM, CRLF/LF, quoted fields,
 * escaped double quotes (`""`), and commas/newlines inside quotes.
 */
export function parseCsv(input: string): string[][] {
	const text = input.startsWith(UTF8_BOM) ? input.slice(1) : input;
	const rows: string[][] = [];
	let row: string[] = [];
	let field = "";
	let inQuotes = false;

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (inQuotes) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					field += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				field += ch;
			}
			continue;
		}
		if (ch === '"') {
			inQuotes = true;
		} else if (ch === ",") {
			row.push(field);
			field = "";
		} else if (ch === "\r" && text[i + 1] === "\n") {
			row.push(field);
			field = "";
			if (row.some((c) => c.length > 0)) rows.push(row);
			row = [];
			i++;
		} else if (ch === "\n" || ch === "\r") {
			row.push(field);
			field = "";
			if (row.some((c) => c.length > 0)) rows.push(row);
			row = [];
		} else {
			field += ch;
		}
	}

	if (field.length > 0 || row.length > 0) {
		row.push(field);
		if (row.some((c) => c.length > 0)) rows.push(row);
	}
	return rows;
}

import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

// PNTC: SHF-P03, SHF-P04, SHF-N02
test.describe("Shift cash contract (#261)", () => {
	test("SHF-P03 SHF-P04 open with modal awal, close with uang aktual: camelCase bodies, values shown as Rupiah", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			shiftClosed: true,
		});
		await page.goto("/id/order");

		await page.getByRole("button", { name: "Buka Mesin Kasir" }).click();
		let dialog = page.getByRole("dialog");
		await dialog.getByLabel("Uang Modal Awal").fill("100000");
		await dialog.getByLabel("Kata Sandi").fill("kasirrahasia");
		await dialog.getByRole("button", { name: "Buka Mesin Kasir" }).click();
		await expect(dialog).toBeHidden();
		expect(api.shiftCalls).toEqual([
			{
				path: "/shifts/start",
				body: { startingCash: 100000, password: "kasirrahasia" },
			},
		]);

		await page
			.getByRole("button", { name: /Mesin Kasir Terbuka|Register Open/ })
			.click();
		dialog = page.getByRole("dialog");
		await dialog.getByLabel("Uang Aktual").fill("107000");
		await dialog.getByLabel("Kata Sandi").fill("kasirrahasia");
		await dialog.getByRole("button", { name: "Tutup Mesin Kasir" }).click();
		expect(api.shiftCalls[1]).toEqual({
			path: "/shifts/end",
			body: { endingCash: 107000, password: "kasirrahasia" },
		});
		await expect(dialog.getByText("Shift Berakhir")).toBeVisible();
		const row = (label: string) =>
			dialog.locator("div.flex.justify-between").filter({ hasText: label });
		await expect(row("Uang Modal Awal")).toContainText("Rp 100.000");
		await expect(row("Uang Aktual")).toContainText("Rp 107.000");
	});

	test("SHF-N02 the mock rejects snake_case start/end bodies like the Worker", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier", shiftClosed: true });
		await page.goto("/id/order");
		const post = (path: string, data: unknown) =>
			page.evaluate(
				async ([p, d]) =>
					(
						await fetch(`/api/v1${p as string}`, {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify(d),
						})
					).status,
				[path, data],
			);
		expect(await post("/shifts/start", { start_cash: 100000 })).toBe(400);
		expect(await post("/shifts/end", { actual_cash_end: 5000 })).toBe(400);
	});
});

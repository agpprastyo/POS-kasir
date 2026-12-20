import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

// PNTC: SHF-P03, SHF-P04, SHF-N01, SHF-N02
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
		await dialog.getByRole("button", { name: "Buka Mesin Kasir" }).click();
		await expect(dialog).toBeHidden();
		expect(api.shiftCalls).toEqual([
			{
				path: "/shifts/start",
				body: { startingCash: 100000 },
			},
		]);

		await page
			.getByRole("button", { name: /Mesin Kasir Terbuka|Register Open/ })
			.click();
		dialog = page.getByRole("dialog");
		await dialog.getByLabel("Uang Aktual").fill("107000");
		await dialog.getByRole("button", { name: "Tutup Mesin Kasir" }).click();
		// The close guard reads the outbox first, so the request follows a beat later.
		await expect.poll(() => api.shiftCalls.length).toBe(2);
		expect(api.shiftCalls[1]).toEqual({
			path: "/shifts/end",
			body: { endingCash: 107000 },
		});
		// #288: web never sends `password` on start/end
		for (const c of api.shiftCalls)
			expect(c.body).not.toHaveProperty("password");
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

	test("SHF-N01 second shift start shows the server message", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			shiftClosed: true,
		});
		await page.goto("/id/order");
		await page.getByRole("button", { name: "Buka Mesin Kasir" }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Uang Modal Awal").fill("100000");
		// another device opens the shift first
		await page.evaluate(() =>
			fetch("/api/v1/shifts/start", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ startingCash: 1 }),
			}),
		);
		await dialog.getByRole("button", { name: "Buka Mesin Kasir" }).click();
		await expect(page.locator("[data-sonner-toast]")).toContainText(
			"already open",
		);
		expect(api.shiftCalls).toHaveLength(2);
	});
});

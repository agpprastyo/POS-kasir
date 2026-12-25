import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

// PNTC: AUTH-P32 AUTH-N75 AUTH-N77 AUTH-P36 AUTH-P59 AUTH-N96 AUTH-N97
test.describe("Custom roles (web)", () => {
	test("AUTH-P32 super admin creates a role from the permission list", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "admin",
			sessionUser: { role: "super_admin" },
		});
		await page.goto("/id/roles");
		await page.getByRole("button", { name: "Tambah Peran" }).click();
		await page.getByLabel("Nama peran").fill("Staf Gudang");
		await page.getByLabel("Tambah produk").click();
		await page.getByLabel("Ubah produk dan stok").click();
		await page.getByLabel("Lihat laporan").click();
		await page.getByRole("button", { name: "Simpan", exact: true }).click();
		await expect(
			page.getByRole("cell", { name: "Staf Gudang", exact: true }),
		).toBeVisible();
		expect(api.roleBodies).toEqual([
			{
				method: "POST",
				name: "Staf Gudang",
				permissions: [
					"product.read",
					"product.create",
					"product.update",
					"report.view",
				],
			},
		]);
	});

	test("AUTH-N77 role without role.manage is sent to /forbidden", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "admin",
			sessionUser: {
				role: "Staf Gudang",
				permissions: ["product.create", "product.update"],
			},
		});
		await page.goto("/id/roles");
		await expect(page).toHaveURL(/\/id\/forbidden$/);
		await page.goto("/id/reports");
		await expect(page).toHaveURL(/\/id\/forbidden$/);
	});

	test("AUTH-N75 super admin role row has no edit or delete", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "admin",
			sessionUser: { role: "super_admin" },
		});
		await page.goto("/id/roles");
		await expect(page.getByRole("cell", { name: "super_admin" })).toBeVisible();
		await expect(page.getByRole("button", { name: /super_admin/ })).toHaveCount(
			0,
		);
		await expect(
			page.getByRole("button", { name: "Hapus cashier" }),
		).toHaveCount(0);
		await expect(
			page.getByRole("button", { name: "Ubah cashier" }),
		).toBeVisible();
	});

	test("AUTH-P36 user create/update/delete without role.manage picks a custom role in the user form", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "admin",
			sessionUser: {
				role: "Pengelola",
				permissions: ["user.create", "user.update", "user.delete", "user.read"],
			},
		});
		api.roles.push({
			id: "role-gudang",
			name: "Staf Gudang",
			permissions: ["product.create", "product.update"],
			isSystem: false,
		});
		await page.goto("/id/users");
		await page.getByRole("button", { name: "Tambah Pengguna" }).click();
		await page.getByRole("combobox").last().click();
		await expect(
			page.getByRole("option", { name: "Staf Gudang" }),
		).toBeVisible();
	});

	test("AUTH-N96 ticking delete locks read; template role stays editable (AUTH-P59)", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "admin",
			sessionUser: { role: "super_admin" },
		});
		await page.goto("/id/roles");
		await page.getByRole("button", { name: "Ubah cashier" }).click();
		await page.getByLabel("Hapus dan pulihkan produk").click();
		const read = page.getByLabel("Lihat produk");
		await expect(read).toBeChecked();
		await expect(read).toBeDisabled();
		await page.getByLabel("Hapus dan pulihkan produk").click();
		await expect(read).toBeEnabled();
		await page.getByLabel("Ubah dan nonaktifkan pengguna").click();
		await page.getByRole("button", { name: "Simpan", exact: true }).click();
		await expect.poll(() => api.roleBodies.length).toBe(1);
		expect(api.roleBodies[0].permissions).toEqual([
			"product.read",
			"user.read",
			"user.update",
		]);
	});

	test("AUTH-N97 own role keeps role.manage locked in the form", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "admin",
			sessionUser: { role: "Pengelola", permissions: ["role.manage"] },
		});
		api.roles.push({
			id: "role-Pengelola",
			name: "Pengelola",
			permissions: ["role.manage"],
			isSystem: false,
		});
		await page.goto("/id/roles");
		await page.getByRole("button", { name: "Ubah Pengelola" }).click();
		const box = page.getByLabel("Kelola peran");
		await expect(box).toBeChecked();
		await expect(box).toBeDisabled();
		await expect(box).toHaveAccessibleDescription(/tidak bisa dicabut/);
	});

	test("AUTH-N97 another role stays freely editable for the same user", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "admin",
			sessionUser: { role: "Pengelola", permissions: ["role.manage"] },
		});
		api.roles.push(
			{
				id: "role-Pengelola",
				name: "Pengelola",
				permissions: ["role.manage"],
				isSystem: false,
			},
			{
				id: "role-gudang",
				name: "Staf Gudang",
				permissions: ["role.manage"],
				isSystem: false,
			},
		);
		await page.goto("/id/roles");
		await page.getByRole("button", { name: "Ubah Staf Gudang" }).click();
		await expect(page.getByLabel("Kelola peran")).toBeEnabled();
	});
});

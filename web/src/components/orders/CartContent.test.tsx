// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CartContent } from "./CartContent";

afterEach(cleanup);

const renderCart = (
	cart: Parameters<typeof CartContent>[0]["cart"],
	canCheckout = true,
) =>
	render(
		<CartContent
			cart={cart}
			t={(k: string) => k}
			customers={[]}
			selectedCustomerId={null}
			setSelectedCustomerId={vi.fn()}
			selectedOrderType={"dine_in" as never}
			setSelectedOrderType={vi.fn()}
			updateQuantity={vi.fn()}
			removeFromCart={vi.fn()}
			calculateTotal={() => 0}
			handleCheckout={vi.fn()}
			canCheckout={canCheckout}
		/>,
	);

describe("CartContent checkout button", () => {
	it("is disabled for an empty cart", () => {
		renderCart([]);
		const btn = screen.getByRole("button", {
			name: /^order\.charge/,
		}) as HTMLButtonElement;
		expect(btn.disabled).toBe(true);
	});

	it("is enabled with an item", () => {
		renderCart([
			{ product: { id: "p", name: "Kopi", price: 1000 }, quantity: 1 },
		]);
		const btn = screen.getByRole("button", {
			name: /^order\.charge/,
		}) as HTMLButtonElement;
		expect(btn.disabled).toBe(false);
	});

	it("is disabled while checkout is not allowed (pending order)", () => {
		renderCart(
			[{ product: { id: "p", name: "Kopi", price: 1000 }, quantity: 1 }],
			false,
		);
		const btn = screen.getByRole("button", {
			name: /^order\.charge/,
		}) as HTMLButtonElement;
		expect(btn.disabled).toBe(true);
	});
});

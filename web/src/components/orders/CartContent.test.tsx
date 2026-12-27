// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CartContent } from "./CartContent";

vi.mock("@/lib/auth/rbac", () => ({
	useRBAC: () => ({ canAccessApi: () => false }),
}));
const wrapper = ({ children }: { children: React.ReactNode }) => (
	<QueryClientProvider client={new QueryClient()}>
		{children}
	</QueryClientProvider>
);

afterEach(cleanup);

const renderCart = (
	cart: Parameters<typeof CartContent>[0]["cart"],
	canCheckout = true,
) =>
	render(
		<CartContent
			cart={cart}
			t={(k: string) => k}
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
		{ wrapper },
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

describe("CartContent cart line", () => {
	const long = {
		product: {
			id: "p",
			name: "Kopi Susu Gula Aren Extra Shot Oat Milk Large Panas",
			price: 8500,
		},
		variant: { id: "v", name: "Large Iced", additional_price: 1000 },
		quantity: 12,
	};

	// PNTC: ORD-P22
	it("keeps one fixed-height nowrap layout with long name, variant and qty >= 10", () => {
		renderCart([long as never]);
		const line = screen.getByTestId("cart-line");
		expect(line.className).toContain("h-22");
		expect(line.querySelector(".flex-wrap")).toBeNull();
		expect(
			screen.getAllByRole("button").filter((b) => line.contains(b)),
		).toHaveLength(3);
	});

	// PNTC: ORD-P22
	it("keeps the variant visible (no shrink, min width) while a long name truncates", () => {
		renderCart([long as never]);
		const variant = screen.getByText("Large Iced");
		expect(variant.className).toContain("shrink-0");
		expect(variant.className).toContain("min-w-12");
		expect(variant.className).toContain("max-w-[40%]");
		const name = screen.getByText(long.product.name);
		expect(name.className).toContain("truncate");
		expect(name.className).not.toContain("shrink-0");
	});

	// PNTC: ORD-N28
	it("renders no image box when the product has no image", () => {
		renderCart([long as never]);
		expect(screen.getByTestId("cart-line").querySelector("img")).toBeNull();
		expect(
			screen.getByTestId("cart-line").querySelector(".bg-muted"),
		).toBeNull();
	});

	it("opens note input and reports edits via updateNote", () => {
		const onNote = vi.fn();
		render(
			<CartContent
				cart={[long as never]}
				t={(k: string) => k}
				selectedCustomerId={null}
				setSelectedCustomerId={vi.fn()}
				selectedOrderType={"dine_in" as never}
				setSelectedOrderType={vi.fn()}
				updateQuantity={vi.fn()}
				updateNote={onNote}
				removeFromCart={vi.fn()}
				calculateTotal={() => 0}
				handleCheckout={vi.fn()}
				canCheckout
			/>,
			{ wrapper },
		);
		fireEvent.click(screen.getByTestId("cart-note-toggle"));
		const input = screen.getByTestId("cart-note-input") as HTMLInputElement;
		expect(input.maxLength).toBe(200);
		fireEvent.change(input, { target: { value: "tanpa gula" } });
		expect(onNote).toHaveBeenCalledWith("p", "tanpa gula", "v");
	});
});

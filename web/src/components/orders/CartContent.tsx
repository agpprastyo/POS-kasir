import { Check, Minus, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { useState } from "react";
import { CustomerPicker } from "@/components/orders/CustomerPicker";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Product, ProductOptionView } from "@/lib/api/query/products";
import type { UiOrderType } from "@/lib/api/types";
import { formatRupiah } from "@/lib/utils";

export interface CartItem {
	product: Product;
	variant?: ProductOptionView;
	quantity: number;
	note?: string;
}

interface CartContentProps {
	cart: CartItem[];
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	selectedCustomerId: string | null;
	setSelectedCustomerId: (id: string | null) => void;
	selectedOrderType: UiOrderType;
	setSelectedOrderType: (type: UiOrderType) => void;
	updateQuantity: (id: string, delta: number, variantId?: string) => void;
	updateNote?: (id: string, note: string, variantId?: string) => void;
	removeFromCart: (id: string, variantId?: string) => void;
	onClearCart?: () => void;
	calculateTotal: () => number;
	handleCheckout: () => void;
	canCheckout: boolean;
}

export function CartContent({
	cart,
	t,
	selectedCustomerId,
	setSelectedCustomerId,
	selectedOrderType,
	setSelectedOrderType,
	updateQuantity,
	updateNote,
	removeFromCart,
	onClearCart,
	calculateTotal,
	handleCheckout,
	canCheckout,
}: CartContentProps) {
	const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
	return (
		<div className="flex flex-col h-full overflow-hidden">
			<div className="flex h-16 items-center gap-2 border-b bg-muted/40 px-4 pr-14 md:pr-4 shrink-0">
				<ShoppingCart className="h-5 w-5 shrink-0" />
				<h2 className="font-semibold truncate min-w-0">
					{t("order.current_order")}
				</h2>
				<span className="ml-auto shrink-0 whitespace-nowrap text-sm font-medium bg-pressed text-ink px-2 py-0.5 rounded-sm font-mono tabular-nums">
					{cart.length} {t("order.items")}
				</span>
				{onClearCart && cart.length > 0 && (
					<AlertDialog>
						<AlertDialogTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								size="icon"
								data-testid="clear-cart-button"
								aria-label="Kosongkan keranjang"
								className="h-11 w-11 shrink-0 rounded-none text-muted-foreground hover:text-destructive hover:bg-destructive/10"
							>
								<Trash2 className="h-4 w-4" />
							</Button>
						</AlertDialogTrigger>
						<AlertDialogContent>
							<AlertDialogHeader>
								<AlertDialogTitle>Kosongkan keranjang?</AlertDialogTitle>
								<AlertDialogDescription>
									Semua item di pesanan saat ini akan dihapus.
								</AlertDialogDescription>
							</AlertDialogHeader>
							<AlertDialogFooter className="grid grid-cols-2 gap-2 sm:grid-cols-2">
								<AlertDialogCancel className="mt-0">
									{t("common.cancel")}
								</AlertDialogCancel>
								<AlertDialogAction variant="destructive" onClick={onClearCart}>
									Kosongkan
								</AlertDialogAction>
							</AlertDialogFooter>
						</AlertDialogContent>
					</AlertDialog>
				)}
			</div>

			<div className="mx-4 mt-4 space-y-3 shrink-0">
				<CustomerPicker
					t={t}
					selectedCustomerId={selectedCustomerId}
					onSelect={setSelectedCustomerId}
				/>

				<Tabs
					value={selectedOrderType}
					onValueChange={(v) => setSelectedOrderType(v as UiOrderType)}
					className="w-full"
				>
					<TabsList className="grid w-full grid-cols-2 group-data-horizontal/tabs:h-auto">
						<TabsTrigger className="h-11" value={"dine_in"}>
							{t("order.order_type.dine_in")}
						</TabsTrigger>
						<TabsTrigger className="h-11" value={"takeaway"}>
							{t("order.order_type.take_away")}
						</TabsTrigger>
					</TabsList>
				</Tabs>
			</div>

			<div className="flex-1 min-h-0">
				<div className="h-full overflow-y-auto">
					<div className="p-4">
						<div className="flex flex-col gap-3">
							{cart.length === 0 ? (
								<div className="h-32 flex flex-col items-center justify-center text-muted-foreground text-sm">
									<ShoppingCart className="h-8 w-8 mb-2 opacity-50" />
									<span>{t("order.empty_cart")}</span>
								</div>
							) : (
								cart.map((item) => {
									const lineKey = `${item.product.id}-${item.variant?.id || "base"}`;
									const showNote = Boolean(openNotes[lineKey] || item.note);
									return (
										<div key={lineKey} className="flex flex-col gap-1">
											<div
												data-testid="cart-line"
												className="flex h-22 items-center gap-3 bg-background p-2 rounded-none border group"
											>
												{item.product.image_url && (
													<div className="h-12 w-12 rounded-none bg-muted overflow-hidden shrink-0">
														<img
															src={item.product.image_url}
															className="h-full w-full object-cover"
														/>
													</div>
												)}
												<div className="flex-1 min-w-0 h-full flex flex-col justify-between">
													<div className="flex items-baseline gap-2 min-w-0">
														<span className="font-medium text-sm truncate leading-tight min-w-0">
															{item.product.name}
														</span>
														{item.variant && (
															<span className="text-sm text-muted-foreground truncate shrink-0 min-w-12 max-w-[40%]">
																{item.variant.name}
															</span>
														)}
														<span className="ml-auto shrink-0 whitespace-nowrap text-sm font-bold font-mono">
															{formatRupiah(
																((item.product.price || 0) +
																	(item.variant?.additional_price || 0)) *
																	item.quantity,
															)}
														</span>
													</div>
													<div className="flex flex-nowrap items-center justify-between gap-2">
														<div className="min-w-0 truncate whitespace-nowrap text-sm text-muted-foreground font-mono">
															{formatRupiah(
																(item.product.price || 0) +
																	(item.variant?.additional_price || 0),
															)}{" "}
															x {item.quantity}
														</div>
														<div className="flex shrink-0 flex-nowrap items-center">
															<Button
																variant="outline"
																size="icon"
																className="h-11 w-11 rounded-none"
																onClick={(e) => {
																	e.stopPropagation();
																	updateQuantity(
																		item.product.id!,
																		-1,
																		item.variant?.id,
																	);
																}}
															>
																<Minus className="h-4 w-4" />
															</Button>
															<span className="w-8 text-center text-sm font-medium font-mono">
																{item.quantity}
															</span>
															<Button
																size="icon"
																className="h-11 w-11 rounded-none"
																onClick={(e) => {
																	e.stopPropagation();
																	updateQuantity(
																		item.product.id!,
																		1,
																		item.variant?.id,
																	);
																}}
															>
																<Plus className="h-4 w-4" />
															</Button>
															<Button
																variant="ghost"
																size="icon"
																className="h-11 w-11 rounded-none text-muted-foreground hover:text-destructive hover:bg-destructive/10"
																onClick={(e) => {
																	e.stopPropagation();
																	removeFromCart(
																		item.product.id!,
																		item.variant?.id,
																	);
																}}
															>
																<Trash2 className="h-4 w-4" />
															</Button>
														</div>
													</div>
												</div>
											</div>
											{updateNote &&
												(showNote ? (
													<div className="flex items-center gap-1.5">
														<input
															type="text"
															ref={(el) => {
																if (el && openNotes[lineKey]) el.focus();
															}}
															maxLength={200}
															enterKeyHint="done"
															data-testid="cart-note-input"
															value={item.note ?? ""}
															placeholder={t("order.note_placeholder")}
															onChange={(e) => {
																if (!item.product.id) return;
																updateNote(
																	item.product.id,
																	e.target.value,
																	item.variant?.id,
																);
															}}
															onKeyDown={(e) => {
																if (e.key === "Enter" || e.key === "Escape") {
																	e.currentTarget.blur();
																	setOpenNotes((prev) => ({
																		...prev,
																		[lineKey]: false,
																	}));
																}
															}}
															className="h-11 flex-1 rounded-none border border-input bg-background px-2.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring"
														/>
														<Button
															type="button"
															variant="outline"
															size="icon"
															className="h-11 w-11 shrink-0 rounded-none"
															aria-label={t("common.clear") || "Hapus"}
															onClick={() => {
																if (item.product.id) {
																	updateNote(
																		item.product.id,
																		"",
																		item.variant?.id,
																	);
																}
																setOpenNotes((prev) => ({
																	...prev,
																	[lineKey]: false,
																}));
															}}
														>
															<X className="h-4 w-4" />
														</Button>
														<Button
															type="button"
															size="icon"
															className="h-11 w-11 shrink-0 rounded-none"
															aria-label={t("common.done") || "Selesai"}
															onClick={() =>
																setOpenNotes((prev) => ({
																	...prev,
																	[lineKey]: false,
																}))
															}
														>
															<Check className="h-4 w-4" />
														</Button>
													</div>
												) : (
													<button
														type="button"
														data-testid="cart-note-toggle"
														onClick={() =>
															setOpenNotes((prev) => ({
																...prev,
																[lineKey]: true,
															}))
														}
														className="self-start text-xs text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
													>
														+ {t("order.note_add")}
													</button>
												))}
										</div>
									);
								})
							)}
						</div>
					</div>
				</div>
			</div>

			<div className="p-4 border-t bg-muted/20 space-y-4 shrink-0 mt-auto">
				<div className="space-y-1.5">
					<div className="flex justify-between text-sm">
						<span className="text-muted-foreground">{t("order.subtotal")}</span>
						<span className="font-mono tabular-nums">
							{formatRupiah(calculateTotal())}
						</span>
					</div>
					<div className="flex justify-between text-sm font-bold border-t pt-2 mt-2">
						<span>{t("order.total")}</span>
						<span className="text-primary font-mono">
							{formatRupiah(calculateTotal())}
						</span>
					</div>
				</div>
				<Button
					className="w-full h-12 text-sm font-mono"
					size="lg"
					disabled={cart.length === 0 || !canCheckout}
					onClick={handleCheckout}
				>
					{t("order.charge")} {formatRupiah(calculateTotal())}
				</Button>
			</div>
		</div>
	);
}

import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ShoppingCart } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CartContent, type CartItem } from "@/components/orders/CartContent";
import { ProductGrid } from "@/components/orders/ProductGrid";
import { ProductSearch } from "@/components/orders/ProductSearch";
import { VariantSelectionDialog } from "@/components/orders/VariantSelectionDialog";
import { PaymentDialog } from "@/components/payment/PaymentDialog";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import { toCreateOrderPayload } from "@/lib/api/adapters";
import { isNetworkError } from "@/lib/api/errors";
import { useCreateOrderMutation } from "@/lib/api/query/orders";
import { usePaymentMethodsListQuery } from "@/lib/api/query/payment-methods";
import {
	type Product,
	type ProductOptionView,
	productDetailQueryOptions,
	useProductsListQuery,
} from "@/lib/api/query/products";
import type { UiOrderType } from "@/lib/api/types";
import { guardRoute } from "@/lib/auth/route-guard";
import { strSearch } from "@/lib/searchParams";
import { toast } from "@/lib/toast";
import { formatDateTime } from "@/lib/utils";
import { CATALOG_STALE_MS, useCatalogCachedAt } from "@/offline/catalog-cache";

const OfflineCashDialog = lazy(
	() => import("@/components/payment/OfflineCashDialog"),
);

export const Route = createFileRoute("/$locale/_dashboard/order")({
	beforeLoad: guardRoute("/$locale/order"),
	// zod was string().optional().catch("all"): absent stays undefined.
	validateSearch: (search) => ({
		category:
			strSearch(search.category) ??
			(search.category === undefined ? undefined : "all"),
	}),
	loaderDeps: ({ search }) => ({ category: search.category }),
	component: OrderPage,
});

function OrderPage() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const navigate = useNavigate({ from: Route.fullPath });
	const searchParams = Route.useSearch();

	const [searchTerm, setSearchTerm] = useState("");
	const productsQuery = useProductsListQuery({
		limit: 100,
		search: searchTerm,
	});
	const products = productsQuery.data?.products || [];

	// Offline catalog (#317): a cache timestamp is recorded only when the
	// data was actually served from the on-device cache (and cleared on the
	// next live fetch), so its presence is the marker signal.
	const cachedAt = useCatalogCachedAt("products");
	const catalogFromCache = cachedAt > 0;
	const catalogStale =
		catalogFromCache && Date.now() - cachedAt > CATALOG_STALE_MS;
	const catalogEmpty =
		!catalogFromCache &&
		productsQuery.isError &&
		isNetworkError(productsQuery.error);

	// Warms the on-device cache so the offline dialog knows the Tunai method id.
	usePaymentMethodsListQuery();

	const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
		null,
	);

	const selectedCategory = searchParams.category || "all";
	const [selectedOrderType, setSelectedOrderType] =
		useState<UiOrderType>("dine_in");

	const categories = useMemo(() => {
		const unique = new Map<string, string>();
		products.forEach((p) => {
			p.categories?.forEach((cat) => {
				if (cat.id && cat.name) {
					unique.set(String(cat.id), cat.name);
				}
			});
		});
		return Array.from(unique.entries())
			.map(([id, name]) => ({ id, name }))
			.sort((a, b) => a.name.localeCompare(b.name));
	}, [products]);

	const filteredProducts = useMemo(() => {
		if (selectedCategory === "all") return products;
		return products.filter((p) =>
			p.categories?.some((cat) => String(cat.id) === selectedCategory),
		);
	}, [selectedCategory, products]);

	const inStockProducts = filteredProducts.filter((p) => (p.stock || 0) > 0);
	const outOfStockProducts = filteredProducts.filter(
		(p) => (p.stock || 0) <= 0,
	);

	const [cart, setCart] = useState<CartItem[]>([]);
	const [isPaymentOpen, setIsPaymentOpen] = useState(false);
	const [isOfflineOpen, setIsOfflineOpen] = useState(false);
	const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);
	const [isLoadingDetailsId, setIsLoadingDetailsId] = useState<string | null>(
		null,
	);

	const [variantSelectionOpen, setVariantSelectionOpen] = useState(false);
	const [productForVariantSelection, setProductForVariantSelection] =
		useState<Product | null>(null);

	const createOrderMutation = useCreateOrderMutation();
	const canCreateOrder = createOrderMutation.isAllowed;

	const addToCart = async (product: Product) => {
		if ((product.stock || 0) <= 0) {
			toast.error(t("order.errors.stock_empty"));
			return;
		}
		setIsLoadingDetailsId(product.id || null);
		try {
			const detail = await queryClient.fetchQuery(
				productDetailQueryOptions(product.id!),
			);
			if (detail.options && detail.options.length > 0) {
				setProductForVariantSelection(detail);
				setVariantSelectionOpen(true);
				return;
			}
			addCartItem(detail);
		} catch (error) {
			console.error(error);
			toast.error(t("order.errors.load_failed"));
		} finally {
			setIsLoadingDetailsId(null);
		}
	};

	const addCartItem = (product: Product, variant?: ProductOptionView) => {
		setCart((prev) => {
			const existing = prev.find(
				(item) =>
					item.product.id === product.id && item.variant?.id === variant?.id,
			);

			const currentQty = existing ? existing.quantity : 0;
			if (currentQty + 1 > (product.stock || 0)) {
				toast.error(t("order.errors.insufficient_stock"));
				return prev;
			}

			if (existing) {
				return prev.map((item) =>
					item.product.id === product.id && item.variant?.id === variant?.id
						? { ...item, quantity: item.quantity + 1 }
						: item,
				);
			}
			return [...prev, { product, variant, quantity: 1 }];
		});
		setVariantSelectionOpen(false);
		setProductForVariantSelection(null);
	};

	const removeFromCart = (productId: string, variantId?: string) => {
		setCart((prev) =>
			prev.filter(
				(item) =>
					!(item.product.id === productId && item.variant?.id === variantId),
			),
		);
	};

	const updateQuantity = (
		productId: string,
		delta: number,
		variantId?: string,
	) => {
		setCart((prev) => {
			return prev.map((item) => {
				if (item.product.id === productId && item.variant?.id === variantId) {
					if (delta > 0 && item.quantity + delta > (item.product.stock || 0)) {
						toast.error(t("order.errors.insufficient_stock"));
						return item;
					}
					const newQty = item.quantity + delta;
					return { ...item, quantity: Math.max(1, newQty) };
				}
				return item;
			});
		});
	};

	const updateNote = (productId: string, note: string, variantId?: string) => {
		setCart((prev) =>
			prev.map((item) =>
				item.product.id === productId && item.variant?.id === variantId
					? { ...item, note }
					: item,
			),
		);
	};

	const calculateTotal = () => {
		return cart.reduce((total, item) => {
			const price =
				(item.product.price || 0) + (item.variant?.additional_price || 0);
			return total + price * item.quantity;
		}, 0);
	};

	// One Idempotency-Key per checkout attempt: a double click or retry of the same
	// cart replays the cached order instead of creating (and deducting stock for) another.
	const checkoutKey = useRef<string | null>(null);
	const checkoutInFlight = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a changed cart is a new attempt
	useEffect(() => {
		checkoutKey.current = null;
	}, [cart, selectedOrderType, selectedCustomerId]);

	const handleCheckout = () => {
		if (cart.length === 0 || checkoutInFlight.current) return;
		if (!navigator.onLine) {
			setIsOfflineOpen(true);
			return;
		}
		checkoutInFlight.current = true;

		checkoutKey.current ??= crypto.randomUUID();
		// Same id as the key: if the answer is lost and the sale falls back to the queue
		// (same clientOrderId), the server returns the order it already made (#404).
		const orderData = {
			...toCreateOrderPayload(cart, selectedOrderType, selectedCustomerId),
			clientOrderId: checkoutKey.current,
		};

		// The mutation's onError already toasts the API message (e.g. 409 Insufficient stock).
		toast.promise(
			createOrderMutation
				.mutateAsync({ body: orderData, idempotencyKey: checkoutKey.current })
				.catch((e) => {
					// Wi-Fi without internet / API down while navigator.onLine is true: queue it.
					if (isNetworkError(e)) setIsOfflineOpen(true);
					throw e;
				})
				.finally(() => {
					checkoutInFlight.current = false;
				}),
			{
				loading: t("order.success.creating"),
				success: (data) => {
					checkoutKey.current = null;
					setCreatedOrderId(data.id || null);
					setIsPaymentOpen(true);
					return t("order.success.created");
				},
			},
		);
	};

	return (
		<div className="flex lg:h-[calc(100dvh-4rem)] gap-2 relative">
			{/* Left: Product Grid */}
			<div className="flex-1 min-w-0 flex flex-col gap-4 lg:overflow-hidden bg-background lg:min-h-0">
				<ProductSearch
					searchTerm={searchTerm}
					onSearchChange={setSearchTerm}
					selectedCategory={selectedCategory}
					onCategoryChange={(v) =>
						navigate({ search: (prev) => ({ ...prev, category: v }) })
					}
					categories={categories}
					t={t}
				/>

				{catalogFromCache && (
					<p
						role="status"
						data-catalog-age={catalogStale ? "stale" : "cached"}
						className={
							catalogStale
								? "bg-destructive/10 px-3 py-1 text-sm font-semibold text-destructive"
								: "bg-brand px-3 py-1 text-sm font-semibold text-on-brand"
						}
					>
						{t(catalogStale ? "offline.catalog_stale" : "offline.catalog_at", {
							date: formatDateTime(cachedAt),
						})}
					</p>
				)}
				{catalogEmpty && (
					<p
						role="status"
						data-catalog-empty
						className="bg-destructive/10 px-3 py-1 text-sm font-semibold text-destructive"
					>
						{t("offline.catalog_empty")}
					</p>
				)}

				<div className="flex-1 min-h-0">
					<ProductGrid
						inStockProducts={inStockProducts}
						outOfStockProducts={outOfStockProducts}
						isLoadingDetailsId={isLoadingDetailsId}
						onAddToCart={addToCart}
						cartQuantities={cart.reduce<Record<string, number>>((acc, item) => {
							if (item.product.id) {
								acc[item.product.id] =
									(acc[item.product.id] ?? 0) + item.quantity;
							}
							return acc;
						}, {})}
						t={t}
					/>
				</div>
			</div>

			{/* Cart Mobile Toggle */}
			<div className="lg:hidden fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-6 z-50">
				<Sheet>
					<SheetTrigger asChild>
						<Button size="lg" className="rounded-none h-14 w-14 p-0 relative">
							<ShoppingCart className="h-6 w-6" />
							{cart.length > 0 && (
								<span className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-xs font-bold h-5 w-5 rounded-none flex items-center justify-center border-2 border-background font-mono">
									{cart.length}
								</span>
							)}
						</Button>
					</SheetTrigger>
					<SheetContent
						side="right"
						aria-describedby={undefined}
						className="p-0 data-[side=right]:w-full sm:max-w-md border-l [&>button]:top-2.5 [&>button]:right-2.5 [&>button]:flex [&>button]:size-11 [&>button]:items-center [&>button]:justify-center"
					>
						<SheetTitle className="sr-only">
							{t("order.current_order")}
						</SheetTitle>
						<CartContent
							cart={cart}
							t={t}
							selectedCustomerId={selectedCustomerId}
							setSelectedCustomerId={setSelectedCustomerId}
							selectedOrderType={selectedOrderType}
							setSelectedOrderType={setSelectedOrderType}
							updateQuantity={updateQuantity}
							updateNote={updateNote}
							removeFromCart={removeFromCart}
							onClearCart={() => setCart([])}
							calculateTotal={calculateTotal}
							handleCheckout={handleCheckout}
							canCheckout={canCreateOrder && !createOrderMutation.isPending}
						/>
					</SheetContent>
				</Sheet>
			</div>

			{/* Right: Cart Sidebar (Desktop) */}
			<div className="hidden lg:flex w-[350px] flex-col rounded-none border bg-card overflow-hidden min-h-0">
				<CartContent
					cart={cart}
					t={t}
					selectedCustomerId={selectedCustomerId}
					setSelectedCustomerId={setSelectedCustomerId}
					selectedOrderType={selectedOrderType}
					setSelectedOrderType={setSelectedOrderType}
					updateQuantity={updateQuantity}
					updateNote={updateNote}
					removeFromCart={removeFromCart}
					onClearCart={() => setCart([])}
					calculateTotal={calculateTotal}
					handleCheckout={handleCheckout}
					canCheckout={canCreateOrder && !createOrderMutation.isPending}
				/>
			</div>

			{/* Payment Dialog Component */}
			<PaymentDialog
				open={isPaymentOpen}
				onOpenChange={setIsPaymentOpen}
				orderId={createdOrderId}
				onPaymentSuccess={() => {
					setCart([]);
					setCreatedOrderId(null);
					setSelectedCustomerId(null);
				}}
			/>

			{isOfflineOpen && (
				<Suspense fallback={null}>
					<OfflineCashDialog
						open
						onOpenChange={setIsOfflineOpen}
						cart={cart}
						orderType={selectedOrderType}
						customerId={selectedCustomerId}
						clientOrderId={checkoutKey.current ?? undefined}
						onQueued={() => {
							setCart([]);
							setSelectedCustomerId(null);
						}}
					/>
				</Suspense>
			)}

			{/* Variant Selection Dialog */}
			<VariantSelectionDialog
				open={variantSelectionOpen}
				onOpenChange={setVariantSelectionOpen}
				product={productForVariantSelection}
				onSelect={addCartItem}
				t={t}
			/>
		</div>
	);
}

import axios, { type AxiosRequestConfig } from "axios";

const BASE_PATH = import.meta.env.VITE_API_BASE || "/api/v1";
const AUTH_BASE_PATH = import.meta.env.VITE_AUTH_BASE || "/api/auth";

export const axiosInstance = axios.create({
	baseURL: BASE_PATH,
	withCredentials: true,
});

export const authAxiosInstance = axios.create({
	baseURL: AUTH_BASE_PATH,
	withCredentials: true,
});

axiosInstance.interceptors.response.use(
	(response) => response,
	async (error) => {
		const originalRequest = error.config;

		if (
			error.response?.status === 401 &&
			!window.location.pathname.includes("/login") &&
			!originalRequest?.url?.includes("/sign-in")
		) {
			const pathSegments = window.location.pathname.split("/").filter(Boolean);
			const locale =
				pathSegments.length > 0 && pathSegments[0].length === 2
					? pathSegments[0]
					: "id";
			window.location.href = `/${locale}/login`;
		}

		return Promise.reject(error);
	},
);

const e = encodeURIComponent;
const ax = axiosInstance;
type Cfg = AxiosRequestConfig;

export const usersApi = {
	usersGet: () => ax.get("/users"),
	usersIdGet: (id: string) => ax.get(`/users/${e(id)}`),
	usersIdDelete: (id: string) => ax.delete(`/users/${e(id)}`),
	usersIdToggleStatusPost: (id: string) =>
		ax.post(`/users/${e(id)}/toggle-status`),
};
export const cancellationReasonsApi = {
	cancellationReasonsGet: () => ax.get("/cancellation-reasons"),
};
export const categoriesApi = {
	categoriesGet: () => ax.get("/categories"),
	categoriesIdGet: (id: number) => ax.get(`/categories/${e(String(id))}`),
	categoriesPost: (body: unknown) => ax.post("/categories", body),
	categoriesIdPut: (id: number, body: unknown) =>
		ax.put(`/categories/${e(String(id))}`, body),
	categoriesIdDelete: (id: number) => ax.delete(`/categories/${e(String(id))}`),
};
export const productsApi = {
	productsGet: () => ax.get("/products"),
	productsTrashGet: () => ax.get("/products/trash"),
	productsIdGet: (id: string) => ax.get(`/products/${e(id)}`),
	productsIdDelete: (id: string) => ax.delete(`/products/${e(id)}`),
	productsIdImagePost: (id: string, image: File) => {
		const form = new FormData();
		form.append("image", image);
		return ax.post(`/products/${e(id)}/image`, form);
	},
	productsIdStockHistoryGet: (id: string) =>
		ax.get(`/products/${e(id)}/stock-history`),
	productsTrashIdRestorePost: (id: string) =>
		ax.post(`/products/trash/${e(id)}/restore`),
};
export const ordersApi = {
	ordersGet: () => ax.get("/orders"),
	ordersIdGet: (id: string) => ax.get(`/orders/${e(id)}`),
	ordersPost: (body: unknown, cfg?: Cfg) => ax.post("/orders", body, cfg),
	ordersIdApplyPromotionPost: (id: string, body: unknown) =>
		ax.post(`/orders/${e(id)}/apply-promotion`, body),
	ordersIdCancelPost: (id: string, body: unknown) =>
		ax.post(`/orders/${e(id)}/cancel`, body),
	ordersIdItemsPatch: (id: string, body: unknown) =>
		ax.patch(`/orders/${e(id)}/items`, body),
	ordersIdPayManualPost: (id: string, body: unknown, cfg?: Cfg) =>
		ax.post(`/orders/${e(id)}/pay/manual`, body, cfg),
	ordersIdPayMidtransPost: (id: string) =>
		ax.post(`/orders/${e(id)}/pay/midtrans`),
	ordersIdRefundPost: (id: string, body: unknown) =>
		ax.post(`/orders/${e(id)}/refund`, body),
	ordersIdUpdateStatusPost: (id: string, body: unknown) =>
		ax.post(`/orders/${e(id)}/update-status`, body),
};
export const paymentMethodsApi = {
	paymentMethodsGet: () => ax.get("/payment-methods"),
};
const range = (path: string) => (startDate: string, endDate: string) =>
	ax.get(path, { params: { startDate, endDate } });
export const reportsApi = {
	reportsCancellationsGet: range("/reports/cancellations"),
	reportsCashierPerformanceGet: range("/reports/cashier-performance"),
	reportsCashierDetailGet: (
		userId: string,
		startDate: string,
		endDate: string,
	) =>
		ax.get(`/reports/cashier-performance/${e(userId)}`, {
			params: { startDate, endDate },
		}),
	reportsDashboardSummaryGet: range("/reports/dashboard-summary"),
	reportsPaymentMethodsGet: range("/reports/payment-methods"),
	reportsProductsGet: range("/reports/products"),
	reportsProfitProductsGet: range("/reports/profit-products"),
	reportsProfitSummaryGet: range("/reports/profit-summary"),
	reportsPromotionsGet: range("/reports/promotions"),
	reportsSalesGet: range("/reports/sales"),
	reportsShiftSummaryGet: range("/reports/shift-summary"),
	reportsLowStockGet: (threshold?: number) =>
		ax.get("/reports/low-stock", { params: { threshold } }),
};
export const settingsApi = {
	settingsPrinterGet: () => ax.get("/settings/printer"),
};
export const printerApi = {
	ordersIdPrintPost: (id: string) => ax.post(`/orders/${e(id)}/print`),
	ordersIdPrintDataGet: (id: string) => ax.get(`/orders/${e(id)}/print-data`),
	settingsPrinterTestPost: () => ax.post("/settings/printer/test"),
	settingsPrinterDiscoverGet: () => ax.get("/settings/printer/discover"),
};
export const customersApi = {
	customersGet: () => ax.get("/customers"),
	customersIdGet: (id: string) => ax.get(`/customers/${e(id)}`),
	customersIdDelete: (id: string) => ax.delete(`/customers/${e(id)}`),
};

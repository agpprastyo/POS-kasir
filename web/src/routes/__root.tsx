import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { ThemeProvider } from "next-themes";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { ThemeManager } from "@/components/ThemeManager.tsx";
import { AuthProvider } from "@/context/AuthContext";
import { ShiftProvider } from "@/context/ShiftContext";

const Toaster = lazy(() => import("@/components/ui/sonner"));
const DevToolsPanel = import.meta.env.DEV
	? lazy(() => import("@/components/DevToolsPanel"))
	: null;

export const Route = createRootRouteWithContext<{
	queryClient: QueryClient;
}>()({
	notFoundComponent: NotFound,
	errorComponent: RootError,
	component: RootComponent,
});

function RootComponent() {
	return (
		<>
			<ThemeProvider attribute="class" defaultTheme="system" enableSystem>
				<AuthProvider>
					<ShiftProvider>
						<ThemeManager />
						<Outlet />
					</ShiftProvider>
				</AuthProvider>
				{import.meta.env.DEV && DevToolsPanel && (
					<Suspense fallback={null}>
						<DevToolsPanel />
					</Suspense>
				)}
			</ThemeProvider>
			<Suspense fallback={null}>
				<Toaster />
			</Suspense>
		</>
	);
}

// biome-ignore lint/suspicious/noExplicitAny: legacy any
function RootError({ error }: { error: any }) {
	const { t } = useTranslation();
	const message =
		error?.message ??
		error?.response?.data?.message ??
		t("errors.default_message");

	return (
		<div
			data-error-page
			className="min-h-screen flex items-center justify-center p-6"
		>
			<div className="text-center max-w-md">
				<h1 className="text-4xl font-extrabold text-foreground mb-2">
					{t("errors.unexpected_error.title")}
				</h1>
				<p className="text-muted-foreground mb-4">
					{t("errors.unexpected_error.desc")}
				</p>
				<pre className="text-sm border border-hairline bg-muted p-3 overflow-auto text-left">
					{String(message)}
				</pre>
				<a
					href="/"
					className="mt-6 inline-flex min-h-11 items-center justify-center bg-primary px-6 py-3 text-primary-foreground hover:bg-inverse-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
				>
					{t("errors.go_home")}
				</a>
			</div>
		</div>
	);
}

function NotFound() {
	const { t } = useTranslation();
	return (
		<div className="min-h-screen flex items-center justify-center p-6">
			<div className="w-full max-w-md p-8 text-center">
				<h1 className="text-6xl font-extrabold text-foreground">
					{t("errors.not_found.title")}
				</h1>
				<p className="mt-4 text-sm text-muted-foreground">
					{t("errors.not_found.desc")}
				</p>
				<a
					href="/"
					className="mt-6 inline-flex min-h-11 items-center justify-center bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground hover:bg-inverse-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
				>
					{t("errors.go_home")}
				</a>
			</div>
		</div>
	);
}

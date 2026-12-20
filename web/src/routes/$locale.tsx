import { createFileRoute, Outlet, useParams } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import i18n, { loadLocale } from "@/lib/i18n";

export const Route = createFileRoute("/$locale")({
	component: LocaleLayout,
	beforeLoad: async ({ params }) => {
		const { locale } = params as { locale?: string };
		if (locale && i18n.language !== locale) {
			await loadLocale(locale);
			i18n.changeLanguage(locale);
		}
	},
});

function LocaleLayout() {
	const { locale } = useParams({ from: "/$locale" });
	const { i18n } = useTranslation();

	useEffect(() => {
		if (locale && i18n.language !== locale) {
			i18n.changeLanguage(locale);
		}
	}, [locale, i18n]);

	return <Outlet />;
}

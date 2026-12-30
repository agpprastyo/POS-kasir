import { createFileRoute } from "@tanstack/react-router";
import {
	Ban,
	CreditCard,
	DatabaseBackup,
	Palette,
	Printer,
	Tag,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { BackupCard } from "@/components/settings/BackupCard.tsx";
import { BrandingSettingsCard } from "@/components/settings/BrandingSettingsCard.tsx";
import { CancellationReasonsCard } from "@/components/settings/CancellationReasonsCard.tsx";
import { CategoriesCard } from "@/components/settings/CategoriesCard.tsx";
import { GeneralSettingsCard } from "@/components/settings/GeneralSettingsCard.tsx";
import { MidtransSettingsCard } from "@/components/settings/MidtransSettingsCard.tsx";
import { NotificationSettingsCard } from "@/components/settings/NotificationSettingsCard.tsx";
import { PaymentMethodsCard } from "@/components/settings/PaymentMethodsCard.tsx";
import { PrinterSettingsCard } from "@/components/settings/PrinterSettingsCard.tsx";
import { ReceiptSettingsCard } from "@/components/settings/ReceiptSettingsCard.tsx";
import { SettingsHeader } from "@/components/settings/SettingsHeader";
import { SmtpSettingsCard } from "@/components/settings/SmtpSettingsCard.tsx";
import { TaxSettingsCard } from "@/components/settings/TaxSettingsCard.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRBAC } from "@/lib/auth/rbac";
import { guardRoute } from "@/lib/auth/route-guard";
import { strSearch } from "@/lib/searchParams";

export const Route = createFileRoute("/$locale/_dashboard/settings")({
	beforeLoad: guardRoute("/$locale/settings"),
	validateSearch: (search) => ({
		tab: strSearch(search.tab) ?? "cancellation",
	}),
	component: SettingsPage,
});

function SettingsPage() {
	const { t } = useTranslation();
	const { tab: wanted } = Route.useSearch();
	const navigate = Route.useNavigate();

	const { canAccessApi } = useRBAC();
	const canViewCancellations = canAccessApi("GET", "/cancellation-reasons");
	const canViewCategories = canAccessApi("GET", "/categories");
	const canViewPaymentMethods = canAccessApi("GET", "/payment-methods");
	const canViewBranding = canAccessApi("GET", "/settings/branding");
	const canViewPrinter = canAccessApi("GET", "/settings/printer");
	const canViewBackup = canAccessApi("GET", "/backups");

	// the default tab may be one this role cannot read: fall back to the first it can
	const visible = [
		canViewCancellations && "cancellation",
		canViewCategories && "category",
		canViewPaymentMethods && "payment-methods",
		canViewBranding && "branding",
		canViewPrinter && "printer",
		canViewBackup && "backup",
	].filter(Boolean);
	const tab = visible.includes(wanted) ? wanted : (visible[0] as string);
	const tabsListRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const active = tabsListRef.current?.querySelector<HTMLElement>(
			'[data-state="active"]',
		);
		active?.scrollIntoView({ inline: "nearest", block: "nearest" });
	}, [tab]);

	return (
		<div className="flex min-w-0 flex-col gap-6">
			<SettingsHeader t={t} />

			<Tabs
				value={tab}
				onValueChange={(val) =>
					navigate({ search: (old) => ({ ...old, tab: val }), replace: true })
				}
				className="min-w-0 space-y-4"
			>
				<TabsList ref={tabsListRef} className="w-full md:w-fit">
					{canViewCancellations && (
						<TabsTrigger
							value="cancellation"
							className="flex items-center gap-2"
						>
							<Ban className="h-4 w-4" />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("settings.tabs.cancellation")}
							</span>
						</TabsTrigger>
					)}

					{canViewCategories && (
						<TabsTrigger value="category" className="flex items-center gap-2">
							<Tag className="h-4 w-4" />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("settings.tabs.category")}
							</span>
						</TabsTrigger>
					)}

					{canViewPaymentMethods && (
						<TabsTrigger
							value="payment-methods"
							className="flex items-center gap-2"
						>
							<CreditCard className="h-4 w-4" />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("settings.tabs.payment_methods")}
							</span>
						</TabsTrigger>
					)}

					{canViewBranding && (
						<TabsTrigger value="branding" className="flex items-center gap-2">
							<Palette className="h-4 w-4" />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("settings.tabs.branding")}
							</span>
						</TabsTrigger>
					)}

					{canViewPrinter && (
						<TabsTrigger value="printer" className="flex items-center gap-2">
							<Printer className="h-4 w-4" />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("settings.tabs.printer")}
							</span>
						</TabsTrigger>
					)}

					{canViewBackup && (
						<TabsTrigger value="backup" className="flex items-center gap-2">
							<DatabaseBackup className="h-4 w-4" />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("settings.tabs.backup")}
							</span>
						</TabsTrigger>
					)}
				</TabsList>

				{canViewCancellations && (
					<TabsContent value="cancellation" className="min-w-0">
						<div className="grid min-w-0 gap-6">
							<CancellationReasonsCard />
						</div>
					</TabsContent>
				)}
				{canViewCategories && (
					<TabsContent value="category" className="min-w-0">
						<div className="grid min-w-0 gap-6">
							<CategoriesCard />
						</div>
					</TabsContent>
				)}
				{canViewPaymentMethods && (
					<TabsContent value="payment-methods" className="min-w-0">
						<div className="grid min-w-0 gap-6">
							<PaymentMethodsCard />
							{canAccessApi("GET", "/settings/midtrans") && (
								<MidtransSettingsCard />
							)}
							{canAccessApi("GET", "/settings/tax") && <TaxSettingsCard />}
						</div>
					</TabsContent>
				)}
				{canViewBranding && (
					<TabsContent value="branding" className="min-w-0">
						<div className="grid min-w-0 gap-6">
							{canAccessApi("GET", "/settings/general") && (
								<GeneralSettingsCard />
							)}
							{canAccessApi("GET", "/settings/smtp") && <SmtpSettingsCard />}
							{canAccessApi("GET", "/settings/notifications") && (
								<NotificationSettingsCard />
							)}
							<BrandingSettingsCard />
						</div>
					</TabsContent>
				)}
				{canViewPrinter && (
					<TabsContent value="printer" className="min-w-0">
						<div className="grid min-w-0 gap-6">
							<PrinterSettingsCard />
							<ReceiptSettingsCard />
						</div>
					</TabsContent>
				)}
				{canViewBackup && (
					<TabsContent value="backup" className="min-w-0">
						<div className="grid min-w-0 gap-6">
							<BackupCard />
						</div>
					</TabsContent>
				)}
			</Tabs>
		</div>
	);
}

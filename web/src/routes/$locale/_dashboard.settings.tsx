import { createFileRoute } from "@tanstack/react-router";
import { Ban, CreditCard, Palette, Printer, ShieldCheck } from "lucide-react";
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

	return (
		<div className="flex flex-col gap-6">
			<SettingsHeader t={t} />

			<Tabs
				value={tab}
				onValueChange={(val) =>
					navigate({ search: (old) => ({ ...old, tab: val }), replace: true })
				}
				className="space-y-4"
			>
				<TabsList>
					{canViewCancellations && (
						<TabsTrigger
							value="cancellation"
							className="flex items-center gap-2"
						>
							<Ban className="h-4 w-4" />
							{t("settings.tabs.cancellation")}
						</TabsTrigger>
					)}

					{canViewCategories && (
						<TabsTrigger value="category" className="flex items-center gap-2">
							<ShieldCheck className="h-4 w-4" />
							{t("settings.tabs.category")}
						</TabsTrigger>
					)}

					{canViewPaymentMethods && (
						<TabsTrigger
							value="payment-methods"
							className="flex items-center gap-2"
						>
							<CreditCard className="h-4 w-4" />
							{t("settings.tabs.payment_methods")}
						</TabsTrigger>
					)}

					{canViewBranding && (
						<TabsTrigger value="branding" className="flex items-center gap-2">
							<Palette className="h-4 w-4" />
							{t("settings.tabs.branding")}
						</TabsTrigger>
					)}

					{canViewPrinter && (
						<TabsTrigger value="printer" className="flex items-center gap-2">
							<Printer className="h-4 w-4" />
							{t("settings.tabs.printer")}
						</TabsTrigger>
					)}

					{canViewBackup && (
						<TabsTrigger value="backup" className="flex items-center gap-2">
							{t("settings.tabs.backup")}
						</TabsTrigger>
					)}
				</TabsList>

				{canViewCancellations && (
					<TabsContent value="cancellation">
						<div className="grid gap-6">
							<CancellationReasonsCard />
						</div>
					</TabsContent>
				)}
				{canViewCategories && (
					<TabsContent value="category">
						<div className="grid gap-6">
							<CategoriesCard />
						</div>
					</TabsContent>
				)}
				{canViewPaymentMethods && (
					<TabsContent value="payment-methods">
						<div className="grid gap-6">
							<PaymentMethodsCard />
							{canAccessApi("GET", "/settings/midtrans") && (
								<MidtransSettingsCard />
							)}
							{canAccessApi("GET", "/settings/tax") && <TaxSettingsCard />}
						</div>
					</TabsContent>
				)}
				{canViewBranding && (
					<TabsContent value="branding">
						<div className="grid gap-6">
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
					<TabsContent value="printer">
						<div className="grid gap-6">
							<PrinterSettingsCard />
							<ReceiptSettingsCard />
						</div>
					</TabsContent>
				)}
				{canViewBackup && (
					<TabsContent value="backup">
						<div className="grid gap-6">
							<BackupCard />
						</div>
					</TabsContent>
				)}
			</Tabs>
		</div>
	);
}

import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ShieldCheck, User } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AccountHeader } from "@/components/account/AccountHeader";
import { TwoFactorCard } from "@/components/account/TwoFactorCard.tsx";
import { UpdateAvatarCard } from "@/components/account/UpdateAvatarCard.tsx";
import { UpdatePasswordCard } from "@/components/account/UpdatePasswordCard.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { meQueryOptions } from "@/lib/api/query/auth";
import { guardRoute } from "@/lib/auth/route-guard";
import { strSearch } from "@/lib/searchParams";

export const Route = createFileRoute("/$locale/_dashboard/account")({
	beforeLoad: guardRoute("/$locale/account"),
	validateSearch: (search) => ({
		tab: strSearch(search.tab) ?? "account",
	}),
	component: AccountPage,
});

function AccountPage() {
	const { t } = useTranslation();
	const { tab } = Route.useSearch();
	const navigate = Route.useNavigate();

	const { data: user } = useSuspenseQuery(meQueryOptions());
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	const profile = (user as any)?.data ?? user;

	return (
		<div className="flex flex-col gap-6">
			<AccountHeader t={t} />

			<Tabs
				value={tab}
				onValueChange={(val) =>
					navigate({ search: (old) => ({ ...old, tab: val }), replace: true })
				}
				className="space-y-4"
			>
				<TabsList className="w-full md:w-fit">
					<TabsTrigger value="account" className="flex items-center gap-2">
						<User className="h-4 w-4" />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("account.tabs.profile")}
						</span>
					</TabsTrigger>
					<TabsTrigger value="security" className="flex items-center gap-2">
						<ShieldCheck className="h-4 w-4" />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("account.tabs.security")}
						</span>
					</TabsTrigger>
				</TabsList>

				<TabsContent
					value="account"
					forceMount
					className="data-[state=inactive]:hidden"
				>
					<div className="grid max-w-xl gap-6">
						<UpdateAvatarCard
							currentAvatar={profile?.avatar}
							username={profile?.username}
						/>
					</div>
				</TabsContent>
				<TabsContent
					value="security"
					forceMount
					className="data-[state=inactive]:hidden"
				>
					<div className="grid max-w-xl gap-6">
						<UpdatePasswordCard />
						<TwoFactorCard enabled={Boolean(profile?.twoFactorEnabled)} />
					</div>
				</TabsContent>
			</Tabs>
		</div>
	);
}

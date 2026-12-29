import {
	createFileRoute,
	redirect,
	useParams,
	useRouter,
} from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LoginForm } from "@/components/auth/LoginForm";
import { SettingsPanel } from "@/components/SettingsPanel.tsx";
import { useAuth } from "@/context/AuthContext";
import { meQueryOptions } from "@/lib/api/query/auth.ts";

export const Route = createFileRoute("/$locale/login")({
	ssr: false,
	loader: async ({ context: { queryClient }, params }) => {
		try {
			const me = await queryClient.ensureQueryData(meQueryOptions());
			if (me) {
				throw redirect({
					to: "/$locale",
					params: { locale: params.locale },
				});
			}
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
		} catch (error: any) {
			const status =
				error?.response?.status ?? error?.status ?? error?.cause?.status;
			if (status === 401) {
				return;
			}
		}
	},
	component: LoginPage,
});

function LoginPage() {
	const { locale } = useParams({ from: "/$locale/login" });
	const { t } = useTranslation();
	const auth = useAuth();
	const router = useRouter();

	return (
		<div className="min-h-screen flex flex-col p-4 sm:p-6 relative bg-background">

			<div className="self-end z-10 mb-4">
				<SettingsPanel />
			</div>
			<div className="flex-1 flex items-center justify-center">
				<LoginForm
					t={t}
					auth={auth}
					locale={locale}
					onSubmitSuccess={async () => {
						await router.invalidate();
						await router.navigate({
							to: "/$locale",
							params: { locale },
							replace: true,
						});
					}}
				/>
			</div>
		</div>
	);
}

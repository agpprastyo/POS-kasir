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
		<div className="min-h-screen flex flex-col p-4 sm:p-6 relative bg-linear-to-br from-primary/5 via-background to-amber/5">
			{/* Decorative elements */}
			<div className="absolute inset-0 overflow-hidden pointer-events-none">
				<div className="absolute -top-24 -left-24 w-96 h-96 rounded-sharp bg-primary/5 blur-3xl" />
				<div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-sharp bg-amber/5 blur-3xl" />
				<div className="absolute top-1/4 right-1/4 w-64 h-64 rounded-sharp bg-primary/3 blur-2xl" />
			</div>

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

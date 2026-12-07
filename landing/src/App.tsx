import { useEffect, useState } from "react";
import { type Dict, dict, type Lang } from "./i18n.ts";

const ORIGIN = "https://kasir.agprastyo.com";
const DEMO_URL = "https://app-kasir.agprastyo.com";
const REPO_URL = "https://github.com/agpprastyo/POS-kasir";
const PATH: Record<Lang, string> = { id: "/", en: "/en" };
const FLOW_LINE =
	"POST /api/v1/orders → D1 batch → /pay/manual | Midtrans Snap → POST /api/v1/orders/midtrans-notification → order:paid → WebSocket";

const langFromPath = (): Lang =>
	location.pathname.replace(/\/+$/, "") === "/en" ? "en" : "id";

const rupiah = (n: number) =>
	new Intl.NumberFormat("id-ID", {
		style: "currency",
		currency: "IDR",
		maximumFractionDigits: 0,
	}).format(n);

function setHead(
	selector: string,
	create: () => HTMLElement,
	attrs: Record<string, string>,
) {
	const el = document.head.querySelector<HTMLElement>(selector) ?? create();
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
	if (!el.isConnected) document.head.append(el);
}

function useHead(lang: Lang, t: Dict) {
	useEffect(() => {
		document.documentElement.lang = t.htmlLang;
		document.title = t.meta.title;
		setHead(
			'meta[name="description"]',
			() =>
				Object.assign(document.createElement("meta"), { name: "description" }),
			{ content: t.meta.description },
		);
		const link = (rel: string, href: string, hreflang?: string) => {
			const sel = hreflang
				? `link[rel="${rel}"][hreflang="${hreflang}"]`
				: `link[rel="${rel}"]:not([hreflang])`;
			setHead(sel, () => document.createElement("link"), {
				rel,
				href,
				...(hreflang ? { hreflang } : {}),
			});
		};
		link("canonical", ORIGIN + PATH[lang]);
		link("alternate", ORIGIN + PATH.id, "id");
		link("alternate", ORIGIN + PATH.en, "en");
		link("alternate", ORIGIN + PATH.id, "x-default");
	}, [lang, t]);
}

const storedTheme = () => {
	try {
		return localStorage.getItem("theme");
	} catch {
		return null;
	}
};

// Initial class is set by the inline script in index.html (no flash).
function useDark() {
	const [dark, setDark] = useState(() =>
		document.documentElement.classList.contains("dark"),
	);
	useEffect(() => {
		document.documentElement.classList.toggle("dark", dark);
	}, [dark]);
	useEffect(() => {
		const mq = matchMedia("(prefers-color-scheme: dark)");
		const sync = () => {
			if (!storedTheme()) setDark(mq.matches);
		};
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	}, []);
	const toggle = () => {
		try {
			localStorage.setItem("theme", dark ? "light" : "dark");
		} catch {
			// storage blocked: choice lasts for this page view only
		}
		setDark(!dark);
	};
	return [dark, toggle] as const;
}

const cell = "px-4 py-3 text-sm";
const textLink = "underline underline-offset-4 hover:bg-pressed hover:text-ink";
const btnPrimary =
	"inline-flex min-h-11 items-center bg-inverse px-5 text-sm font-medium text-on-inverse hover:bg-inverse-hover";
const btnSecondary =
	"inline-flex min-h-11 items-center border border-ink px-5 text-sm font-medium text-ink hover:bg-pressed";
const wrap = "mx-auto w-full max-w-6xl border-x border-hairline";

function Header({
	lang,
	t,
	dark,
	onToggle,
}: {
	lang: Lang;
	t: Dict;
	dark: boolean;
	onToggle: () => void;
}) {
	return (
		<header className="border-b border-hairline bg-paper">
			<div className={`${wrap} grid grid-cols-12`}>
				<a
					href={PATH[lang]}
					className="col-span-12 border-b border-hairline px-4 py-3 font-mono text-sm font-semibold uppercase tracking-widest text-ink sm:col-span-3 sm:border-b-0 sm:border-r"
				>
					POS Kasir
				</a>
				<nav className="col-span-12 flex flex-wrap sm:col-span-9 sm:justify-end">
					{(
						[
							["#flow", t.nav.flow],
							["#surfaces", t.nav.surfaces],
							["#faq", t.nav.faq],
						] as const
					).map(([href, label]) => (
						<a
							key={href}
							href={href}
							className={`${cell} text-ink hover:bg-pressed`}
						>
							{label}
						</a>
					))}
					<a href={REPO_URL} className={`${cell} text-ink hover:bg-pressed`}>
						{t.nav.repo}
					</a>
					<nav
						aria-label={t.nav.langLabel}
						className={`${cell} font-mono text-ink`}
					>
						{(["id", "en"] as const).map((l, i) => (
							<span key={l}>
								{i > 0 && " / "}
								<a
									href={PATH[l]}
									lang={l}
									hrefLang={l}
									aria-current={l === lang ? "true" : undefined}
									className={
										l === lang
											? "font-semibold underline underline-offset-4"
											: "hover:bg-pressed"
									}
								>
									{l.toUpperCase()}
								</a>
							</span>
						))}
					</nav>
					<button
						type="button"
						onClick={onToggle}
						className={`${cell} cursor-pointer text-ink hover:bg-pressed`}
					>
						{dark ? t.nav.themeToLight : t.nav.themeToDark}
					</button>
				</nav>
			</div>
		</header>
	);
}

function Terminal({ t }: { t: Dict["terminal"] }) {
	const total = t.items.reduce((s, i) => s + i.qty * i.price, 0);
	const row = "flex justify-between gap-4";
	return (
		<div
			role="img"
			aria-label={`${t.title}: ${t.sample}`}
			className="on-dark border border-band-line-2 bg-band font-mono text-xs text-on-band sm:text-sm"
		>
			<div className="flex justify-between gap-4 border-b border-band-line-2 px-4 py-2 text-on-band-2">
				<span>{t.title}</span>
				<span>{t.sample}</span>
			</div>
			<ul className="px-4 py-3">
				{t.items.map((i) => (
					<li key={i.name} className={`${row} py-1`}>
						<span>
							{i.qty} × {i.name}
						</span>
						<span>{rupiah(i.qty * i.price)}</span>
					</li>
				))}
			</ul>
			<div className="border-t border-band-line-2 px-4 py-3">
				<p className={`${row} font-semibold text-on-band-strong`}>
					<span>{t.total}</span>
					<span>{rupiah(total)}</span>
				</p>
				<p className={`${row} pt-1 text-on-band-2`}>
					<span>{t.method}</span>
					<span>{t.methodValue}</span>
				</p>
				<p className={`${row} pt-1 text-on-band-2`}>
					<span>{t.status}</span>
					<span>{t.statusValue}</span>
				</p>
			</div>
		</div>
	);
}

function Hero({ t }: { t: Dict }) {
	return (
		<section className="border-b border-hairline">
			<div className={`${wrap} grid grid-cols-12`}>
				<div className="col-span-12 border-hairline px-4 py-10 sm:px-6 sm:py-16 lg:col-span-7 lg:border-r">
					<h1 className="text-3xl font-semibold leading-tight text-ink sm:text-4xl lg:text-5xl">
						{t.hero.title}
					</h1>
					<p className="mt-5 max-w-xl text-base leading-relaxed text-ink-2">
						{t.hero.lead}
					</p>
					<div className="mt-8 flex flex-wrap gap-3">
						<a href={DEMO_URL} className={btnPrimary}>
							{t.hero.demo}
						</a>
						<a href={REPO_URL} className={btnSecondary}>
							{t.hero.repo}
						</a>
					</div>
					<p className="mt-8 break-words font-mono text-xs leading-relaxed text-ink-2">
						{t.hero.stack}
					</p>
				</div>
				<div className="col-span-12 border-t border-hairline px-4 py-10 sm:px-6 lg:col-span-5 lg:border-t-0 lg:py-16">
					<Terminal t={t.terminal} />
				</div>
			</div>
		</section>
	);
}

function Flow({ t }: { t: Dict["flow"] }) {
	return (
		<section id="flow" className="scroll-mt-4 border-b border-hairline">
			<div className={`${wrap} px-4 py-12 sm:px-6 sm:py-16`}>
				<h2 className="text-2xl font-semibold text-ink sm:text-3xl">
					{t.title}
				</h2>
				<p className="mt-3 max-w-2xl text-ink-2">{t.lead}</p>
				<p className="on-dark mt-8 whitespace-pre-wrap break-words border border-band-line-2 bg-band-code p-4 font-mono text-xs leading-relaxed text-on-band-soft sm:text-sm">
					{FLOW_LINE}
				</p>
				<ol className="mt-px grid list-none gap-px border border-hairline bg-hairline sm:grid-cols-2 lg:grid-cols-3">
					{t.steps.map((s) => (
						<li key={s.title} className="bg-paper p-5">
							<h3 className="font-mono text-sm font-semibold text-ink">
								{s.title}
							</h3>
							<p className="mt-2 text-sm leading-relaxed text-ink-2">
								{s.body}
							</p>
						</li>
					))}
				</ol>
			</div>
		</section>
	);
}

function Surface({ s }: { s: Dict["surfaces"]["cashier"] }) {
	return (
		<div className="bg-paper p-5 sm:p-6">
			<h3 className="text-xl font-semibold text-ink">{s.name}</h3>
			<p className="mt-1 font-mono text-xs text-ink-2">{s.role}</p>
			<ul className="mt-5 list-none border-t border-hairline">
				{s.items.map((item) => (
					<li
						key={item}
						className="border-b border-hairline py-3 text-sm leading-relaxed text-ink-2"
					>
						{item}
					</li>
				))}
			</ul>
		</div>
	);
}

function Surfaces({ t }: { t: Dict["surfaces"] }) {
	return (
		<section id="surfaces" className="scroll-mt-4 border-b border-hairline">
			<div className={`${wrap} px-4 py-12 sm:px-6 sm:py-16`}>
				<h2 className="text-2xl font-semibold text-ink sm:text-3xl">
					{t.title}
				</h2>
				<p className="mt-3 max-w-2xl text-ink-2">{t.roles}</p>
				<div className="mt-8 grid gap-px border border-hairline bg-hairline md:grid-cols-2">
					<Surface s={t.cashier} />
					<Surface s={t.owner} />
				</div>
			</div>
		</section>
	);
}

function Faq({ t }: { t: Dict["faq"] }) {
	return (
		<section id="faq" className="scroll-mt-4 border-b border-hairline">
			<div className={`${wrap} px-4 py-12 sm:px-6 sm:py-16`}>
				<h2 className="text-2xl font-semibold text-ink sm:text-3xl">
					{t.title}
				</h2>
				<div className="mt-8 border-t border-hairline">
					{t.items.map((i) => (
						<details key={i.q} className="border-b border-hairline">
							<summary className="min-h-11 cursor-pointer py-3 font-medium text-ink hover:bg-pressed">
								{i.q}
							</summary>
							<p className="max-w-3xl pb-4 leading-relaxed text-ink-2">{i.a}</p>
						</details>
					))}
				</div>
			</div>
		</section>
	);
}

function Cta({ t }: { t: Dict["cta"] }) {
	return (
		<section className="on-dark border-b border-band-edge bg-band text-on-band">
			<div className="mx-auto w-full max-w-6xl border-x border-band-line px-4 py-12 sm:px-6 sm:py-16">
				<h2 className="text-2xl font-semibold text-on-band-strong sm:text-3xl">
					{t.title}
				</h2>
				<p className="mt-3 max-w-xl text-on-band-2">{t.body}</p>
				<div className="mt-8 flex flex-wrap gap-3">
					<a
						href={DEMO_URL}
						className="inline-flex min-h-11 items-center bg-accent px-5 text-sm font-medium text-on-accent hover:bg-accent-hover"
					>
						{t.demo}
					</a>
					<a
						href={REPO_URL}
						className="inline-flex min-h-11 items-center border border-band-line-2 px-5 text-sm font-medium text-on-band-soft hover:bg-band-hover"
					>
						{t.repo}
					</a>
				</div>
			</div>
		</section>
	);
}

export default function App() {
	const lang = langFromPath();
	const t = dict[lang];
	const [dark, toggle] = useDark();
	useHead(lang, t);
	return (
		<>
			<Header lang={lang} t={t} dark={dark} onToggle={toggle} />
			<main>
				<Hero t={t} />
				<Flow t={t.flow} />
				<Surfaces t={t.surfaces} />
				<Faq t={t.faq} />
				<Cta t={t.cta} />
			</main>
			<footer>
				<div
					className={`${wrap} flex flex-wrap justify-between gap-2 px-4 py-6 font-mono text-xs text-ink-2 sm:px-6`}
				>
					<span>{t.footer.version}</span>
					<a href={REPO_URL} className={textLink}>
						{t.footer.note}
					</a>
				</div>
			</footer>
		</>
	);
}

import type { KeyboardEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { type Dict, dict, type Lang } from "./i18n.ts";
import type { Doc, Legal } from "./legal.ts";

const ORIGIN = "https://lokakas.id";
const DEMO_URL = import.meta.env.VITE_DEMO_URL || "https://app.lokakas.id";
const REPO_URL = "https://github.com/agpprastyo/POS-kasir";
const ROLES = ["Admin", "Manager", "Cashier"] as const;
// Public on purpose: the production instance is a demo.
const PASSWORD = "passwordrahasia";
const DEPLOY_URL =
	"https://deploy.workers.cloudflare.com/?url=https://github.com/agpprastyo/POS-kasir";
const EMAIL = "support@lokakas.id";
const SELF_HOST_URL = `${REPO_URL}/blob/master/docs/self-host.md`;
const MAKER_URL = "https://agprastyo.com";
const EXT = { target: "_blank", rel: "noopener noreferrer" } as const;
const PAGES = ["privacy", "terms"] as const;
type Page = (typeof PAGES)[number];
type Route = { lang: Lang; page: Page | "home" | "notFound" };

const pathFor = (lang: Lang, page: Page | "home" = "home") =>
	(lang === "en" ? "/en" : "") + (page === "home" ? "" : `/${page}`) || "/";

// Unknown paths render notFound; Workers assets answer them with 404.html and status 404 (see vite.config.ts).
const routeFromPath = (): Route => {
	const path = location.pathname.replace(/\/+$/, "");
	const lang: Lang = path === "/en" || path.startsWith("/en/") ? "en" : "id";
	const rest = lang === "en" ? path.slice(3) : path;
	if (rest === "") return { lang, page: "home" };
	const page = PAGES.find((p) => rest === `/${p}`);
	return { lang, page: page ?? "notFound" };
};

const idr = new Intl.NumberFormat("id-ID", {
	style: "currency",
	currency: "IDR",
	maximumFractionDigits: 0,
});
const rupiah = (n: number) => idr.format(n);

function setHead(
	selector: string,
	create: () => HTMLElement,
	attrs: Record<string, string>,
) {
	const el = document.head.querySelector<HTMLElement>(selector) ?? create();
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
	if (!el.isConnected) document.head.append(el);
}

function useHead({ lang, page }: Route, t: Dict) {
	useEffect(() => {
		const doc = page === "privacy" || page === "terms" ? t.legal[page] : null;
		const title = doc ? `${doc.title} — LokaKas` : t.meta.title;
		document.documentElement.lang = t.htmlLang;
		document.title = page === "notFound" ? t.notFound.title : title;
		setHead(
			'meta[name="description"]',
			() =>
				Object.assign(document.createElement("meta"), { name: "description" }),
			{ content: doc ? doc.description : t.meta.description },
		);
		const robots = document.head.querySelector('meta[name="robots"]');
		if (page === "notFound") {
			setHead(
				'meta[name="robots"]',
				() => Object.assign(document.createElement("meta"), { name: "robots" }),
				{ content: "noindex" },
			);
			return;
		}
		robots?.remove();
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
		link("canonical", ORIGIN + pathFor(lang, page));
		link("alternate", ORIGIN + pathFor("id", page), "id");
		link("alternate", ORIGIN + pathFor("en", page), "en");
		link("alternate", ORIGIN + pathFor("id", page), "x-default");
	}, [lang, page, t]);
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

const darkBtn =
	"border border-band-line-2 bg-band-raised text-on-band-soft hover:bg-band-hover";

const btn =
	"inline-flex min-h-11 items-center justify-center gap-1.5 rounded-none px-3 text-sm font-medium transition-colors duration-150";

function TopBar({
	lang,
	page,
	t,
	dark,
	onToggle,
}: {
	lang: Lang;
	page: Route["page"];
	t: Dict;
	dark: boolean;
	onToggle: () => void;
}) {
	const [menuOpen, setMenuOpen] = useState(false);
	const navLink =
		"inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-medium text-ink underline-offset-4 hover:underline";
	const langNav = (
		<nav aria-label={t.nav.langLabel} className="font-mono text-sm text-ink">
			{(["id", "en"] as const).map((l, i) => (
				<span key={l}>
					{i > 0 && " / "}
					<a
						href={pathFor(l, page === "notFound" ? "home" : page)}
						lang={l}
						hrefLang={l}
						aria-current={l === lang ? "true" : undefined}
						className={`inline-flex min-h-11 min-w-11 items-center justify-center ${
							l === lang
								? "font-semibold underline underline-offset-4"
								: "hover:underline"
						}`}
					>
						{l.toUpperCase()}
					</a>
				</span>
			))}
		</nav>
	);
	return (
		<header className="sticky top-0 z-20 border-b border-hairline bg-paper">
			<div className="flex min-h-12 items-center justify-between gap-3 px-4 py-1 sm:px-6">
				<a
					href={pathFor(lang)}
					className="inline-flex min-h-11 min-w-11 shrink-0 items-center gap-2 font-mono text-sm font-semibold text-ink"
				>
					<img src="/logo.svg" alt="" className="h-6 w-6" />
					LokaKas
				</a>
				<span className="hidden font-mono text-xs uppercase tracking-widest text-ink-2 lg:block">
					{t.nav.tagline}
				</span>
				<nav className="hidden items-center gap-x-4 md:flex lg:gap-x-5">
					{langNav}
					<button
						type="button"
						onClick={onToggle}
						className={`${navLink} cursor-pointer`}
					>
						{dark ? t.nav.themeToLight : t.nav.themeToDark}
					</button>
					<a href={`${pathFor(lang)}#pricing`} className={navLink}>
						{t.nav.pricing}
					</a>
					<a href={`${pathFor(lang)}#faq`} className={navLink}>
						{t.nav.faq}
					</a>
					<a href={REPO_URL} {...EXT} className={navLink}>
						{t.nav.repo} ↗
					</a>
					<a
						href={DEMO_URL}
						{...EXT}
						className={`${btn} bg-accent font-semibold text-on-accent hover:bg-accent-hover`}
					>
						{t.nav.demo} ↗
					</a>
				</nav>
				<div className="flex items-center gap-2 md:hidden">
					<a
						href={DEMO_URL}
						{...EXT}
						className={`${btn} bg-accent font-semibold text-on-accent hover:bg-accent-hover`}
					>
						{t.nav.demo} ↗
					</a>
					<button
						type="button"
						aria-expanded={menuOpen}
						aria-controls="mobile-nav"
						onClick={() => setMenuOpen((o) => !o)}
						className={`${btn} min-w-11 cursor-pointer border border-hairline bg-paper text-ink hover:bg-raised`}
					>
						{menuOpen ? t.nav.closeMenu : t.nav.menu}
					</button>
				</div>
			</div>
			{menuOpen && (
				<nav
					id="mobile-nav"
					aria-label={t.nav.menu}
					className="flex flex-col border-t border-hairline bg-paper px-4 pb-3 pt-1 md:hidden"
				>
					<div className="flex items-center justify-between border-b border-hairline py-1">
						{langNav}
						<button
							type="button"
							onClick={onToggle}
							className={`${navLink} cursor-pointer`}
						>
							{dark ? t.nav.themeToLight : t.nav.themeToDark}
						</button>
					</div>
					<a
						href={`${pathFor(lang)}#pricing`}
						onClick={() => setMenuOpen(false)}
						className="inline-flex min-h-11 items-center border-b border-hairline text-sm font-medium text-ink"
					>
						{t.nav.pricing}
					</a>
					<a
						href={`${pathFor(lang)}#faq`}
						onClick={() => setMenuOpen(false)}
						className="inline-flex min-h-11 items-center border-b border-hairline text-sm font-medium text-ink"
					>
						{t.nav.faq}
					</a>
					<a
						href={REPO_URL}
						{...EXT}
						onClick={() => setMenuOpen(false)}
						className="inline-flex min-h-11 items-center text-sm font-medium text-ink"
					>
						{t.nav.repo} ↗
					</a>
				</nav>
			)}
		</header>
	);
}

type Line = { name: string; price: number; qty: number };

function Receipt({
	t,
	lines,
	total,
	status,
	onPrint,
}: {
	t: Dict["workbench"];
	lines: Line[];
	total: number;
	status: string;
	onPrint: () => void;
}) {
	return (
		<div className="flex flex-col items-center gap-6">
			<div className="receipt-zigzag w-full max-w-[272px] bg-receipt px-4 pb-6 pt-5 font-mono text-[11px] leading-snug text-receipt-ink">
				<p className="text-center font-semibold uppercase tracking-wider">
					{t.shop}
				</p>
				<p className="mt-2 flex justify-between text-receipt-ink-2">
					<span>{t.sample}</span>
					<span>{t.cashier}</span>
				</p>
				<hr className="my-2 border-t border-dashed border-receipt-ink" />
				{lines.length === 0 ? (
					<p className="py-3 text-center text-receipt-ink-2">{t.empty}</p>
				) : (
					<ul>
						{lines.map((l) => (
							<li key={l.name} className="mb-1">
								<div className="uppercase">{l.name}</div>
								<div className="flex justify-between text-receipt-ink-2">
									<span>
										{l.qty} x {l.price.toLocaleString("id-ID")}
									</span>
									<span className="text-receipt-ink">
										{(l.qty * l.price).toLocaleString("id-ID")}
									</span>
								</div>
							</li>
						))}
					</ul>
				)}
				<hr className="my-2 border-t border-dashed border-receipt-ink" />
				<p
					aria-live="polite"
					className="flex justify-between text-xs font-semibold uppercase"
				>
					<span>{t.total}</span>
					<span>{rupiah(total)}</span>
				</p>
				<p className="mt-3 text-center text-receipt-ink-2">{t.thanks}</p>
			</div>
			<button
				type="button"
				onClick={onPrint}
				className={`${btn} min-h-11 bg-inverse text-on-inverse hover:bg-inverse-hover`}
			>
				{t.print}
			</button>
			<p role="status" className="min-h-5 text-center text-sm text-ink-2">
				{status}
			</p>
		</div>
	);
}

function Workbench({ t }: { t: Dict["workbench"] }) {
	const [qty, setQty] = useState<Record<string, number>>({});
	const [status, setStatus] = useState("");
	const lines = t.items
		.filter((p) => qty[p.name])
		.map((p) => ({ ...p, qty: qty[p.name] }));
	const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
	const add = (name: string) =>
		setQty((q) => ({ ...q, [name]: (q[name] ?? 0) + 1 }));
	const sub = (name: string) =>
		setQty((q) => {
			const { [name]: cur = 0, ...rest } = q;
			return cur > 1 ? { ...rest, [name]: cur - 1 } : rest;
		});
	const print = () => setStatus(lines.length === 0 ? t.printEmpty : t.printed);

	return (
		<div className="grid scroll-mt-14 border-b border-hairline lg:grid-cols-12">
			<div className="bg-panel px-4 py-6 sm:px-6 lg:col-span-7 lg:py-10">
				<div className="mb-4 flex items-center justify-between gap-3">
					<h2 className="text-sm font-semibold text-ink">{t.title}</h2>
					<button
						type="button"
						onClick={() => {
							setQty({});
							setStatus("");
						}}
						className={`${btn} border border-ink text-ink hover:bg-inverse hover:text-on-inverse`}
					>
						{t.reset}
					</button>
				</div>
				<div className="grid grid-cols-2 gap-px border border-hairline bg-hairline sm:grid-cols-3">
					{t.items.map((p) => {
						const n = qty[p.name] ?? 0;
						return (
							<div key={p.name} className="relative bg-paper">
								<button
									type="button"
									onClick={() => add(p.name)}
									aria-label={`${t.add} ${p.name}, ${rupiah(p.price)}, ${t.count} ${n}`}
									className="flex min-h-32 w-full flex-col justify-end p-3 text-left transition-colors duration-150 hover:bg-raised active:bg-pressed sm:min-h-40"
								>
									<span className="block text-base font-medium leading-tight text-ink">
										{p.name}
									</span>
									<span className="mt-1 block font-mono text-sm text-ink">
										{rupiah(p.price)}
									</span>
								</button>
								<span
									aria-hidden="true"
									className={`pointer-events-none absolute right-2 top-2 min-w-6 border px-1 text-center font-mono text-xs ${
										n
											? "border-inverse bg-inverse text-on-inverse"
											: "border-hairline text-ink-2"
									}`}
								>
									×{n}
								</span>
								<button
									type="button"
									onClick={() => sub(p.name)}
									disabled={!n}
									aria-label={`${t.reduce} ${p.name}`}
									className="absolute bottom-2 right-2 inline-flex size-11 items-center justify-center border border-ink bg-paper font-mono text-sm text-ink hover:bg-inverse hover:text-on-inverse disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-paper disabled:hover:text-ink"
								>
									-
								</button>
							</div>
						);
					})}
				</div>
			</div>
			<div className="border-t border-hairline bg-paper px-4 py-10 sm:px-6 lg:col-span-5 lg:border-l lg:border-t-0 lg:px-12 lg:py-14">
				<Receipt
					t={t}
					lines={lines}
					total={total}
					status={status}
					onPrint={print}
				/>
			</div>
		</div>
	);
}

function Hero({ t }: { t: Dict }) {
	return (
		<section>
			<div className="grid border-b border-hairline lg:grid-cols-12">
				<div className="px-4 pb-10 pt-12 sm:px-6 sm:pt-16 lg:col-span-8 lg:pb-16 lg:pt-24">
					<h1 className="text-4xl font-medium leading-[0.98] tracking-[-0.04em] text-ink sm:text-6xl lg:text-7xl">
						{t.hero.title}
					</h1>
				</div>
				<div className="flex flex-col justify-end gap-6 border-t border-hairline px-4 py-8 sm:px-6 lg:col-span-4 lg:border-l lg:border-t-0">
					<p className="text-base text-ink">{t.hero.lead}</p>
					<div className="flex flex-wrap gap-3">
						<a
							href={DEMO_URL}
							{...EXT}
							className={`${btn} min-h-11 bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover`}
						>
							{t.hero.demo}
						</a>
						<a
							href={REPO_URL}
							{...EXT}
							className={`${btn} min-h-11 border border-ink px-4 text-ink hover:bg-inverse hover:text-on-inverse`}
						>
							{t.hero.repo}
						</a>
					</div>
				</div>
			</div>
			<Workbench t={t.workbench} />
		</section>
	);
}

function SpecStrip({ specs }: { specs: Dict["specs"] }) {
	return (
		<section className="grid grid-cols-1 divide-y divide-hairline border-b border-hairline sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
			{specs.map((s) => (
				<div key={s.title} className="px-4 py-6 sm:px-6 sm:py-8">
					<h2 className="text-sm font-semibold text-ink">{s.title}</h2>
					<p className="mt-2 text-sm text-ink-2">{s.body}</p>
				</div>
			))}
		</section>
	);
}

function Benefits({ t }: { t: Dict["benefits"] }) {
	return (
		<section className="grid border-b border-hairline lg:grid-cols-12">
			<div className="flex flex-col items-start gap-4 px-4 py-6 sm:px-6 sm:py-8 lg:col-span-4">
				<h2 className="text-sm font-semibold text-ink">{t.title}</h2>
				<p className="text-sm text-ink-2">{t.lead}</p>
				<a
					href={DEMO_URL}
					{...EXT}
					className={`${btn} min-h-11 bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover`}
				>
					{t.demo}
				</a>
			</div>
			<ul className="grid gap-px border-t border-hairline bg-hairline sm:grid-cols-2 lg:col-span-8 lg:border-l lg:border-t-0">
				{t.items.map((i) => (
					<li key={i.title} className="bg-paper px-4 py-6 sm:px-6 sm:py-8">
						<h3 className="text-sm font-semibold text-ink">{i.title}</h3>
						<p className="mt-2 text-sm text-ink-2">{i.body}</p>
					</li>
				))}
			</ul>
		</section>
	);
}

function Faq({ t }: { t: Dict["faq"] }) {
	return (
		<section
			id="faq"
			className="grid scroll-mt-14 border-b border-hairline lg:grid-cols-12"
		>
			<h2 className="px-4 py-6 text-sm font-semibold text-ink sm:px-6 sm:py-8 lg:col-span-4">
				{t.title}
			</h2>
			<div className="divide-y divide-hairline border-t border-hairline lg:col-span-8 lg:border-l lg:border-t-0">
				{t.items.map((i) => (
					<details key={i.q}>
						<summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium text-ink hover:bg-raised sm:px-6">
							{i.q}
						</summary>
						<p className="max-w-3xl px-4 pb-4 text-sm text-ink-2 sm:px-6">
							{i.a}
						</p>
					</details>
				))}
			</div>
		</section>
	);
}

function Pricing({ t }: { t: Dict["pricing"] }) {
	return (
		<section
			id="pricing"
			className="grid scroll-mt-14 border-b border-hairline lg:grid-cols-12"
		>
			<h2 className="px-4 py-6 text-sm font-semibold text-ink sm:px-6 sm:py-8 lg:col-span-4">
				{t.title}
			</h2>
			<div className="flex flex-col items-start gap-4 border-t border-hairline px-4 py-6 sm:px-6 sm:py-8 lg:col-span-8 lg:border-l lg:border-t-0">
				<h3 className="text-base font-semibold text-ink">{t.name}</h3>
				<p className="text-4xl font-medium tracking-[-0.04em] text-ink">
					{t.price}
				</p>
				<p className="max-w-3xl text-sm text-ink-2">{t.body}</p>
				<ul className="max-w-3xl list-disc pl-5 text-sm text-ink-2">
					{t.items.map((i) => (
						<li key={i}>{i}</li>
					))}
				</ul>
				<p className="max-w-3xl text-sm text-ink-2">{t.note}</p>
				<div className="flex flex-wrap gap-3">
					<a
						href={SELF_HOST_URL}
						{...EXT}
						className={`${btn} min-h-11 bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover`}
					>
						{t.selfHost}
					</a>
					<a
						href={REPO_URL}
						{...EXT}
						className={`${btn} min-h-11 border border-ink px-4 text-ink hover:bg-inverse hover:text-on-inverse`}
					>
						{t.repo}
					</a>
				</div>
			</div>
		</section>
	);
}

function CopyButton({
	text,
	label,
	t,
}: {
	text: string;
	label: string;
	t: Dict["demo"];
}) {
	const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
	useEffect(() => {
		if (state === "idle") return;
		const id = setTimeout(() => setState("idle"), 2000);
		return () => clearTimeout(id);
	}, [state]);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(text);
			setState("ok");
		} catch {
			setState("fail");
		}
	};
	return (
		<>
			<button
				type="button"
				onClick={copy}
				aria-label={`${t.copy} ${label}`}
				className={`${btn} ${darkBtn} min-h-11 shrink-0`}
			>
				{state === "ok" ? t.copied : t.copy}
			</button>
			<span role="status" className="sr-only">
				{state === "ok" ? t.copied : state === "fail" ? t.copyFailed : ""}
			</span>
		</>
	);
}

function DemoRow({
	label,
	value,
	t,
}: {
	label: string;
	value: string;
	t: Dict["demo"];
}) {
	return (
		<div className="flex items-center justify-between gap-3 border-b border-band-line py-3">
			<div className="min-w-0">
				<div className="text-xs text-on-band-2">{label}</div>
				<div className="break-all font-mono text-sm text-on-band">{value}</div>
			</div>
			<CopyButton text={value} label={label} t={t} />
		</div>
	);
}

function Tabs({ t }: { t: Dict["demo"] }) {
	const [role, setRole] = useState(0);
	const refs = useRef<(HTMLButtonElement | null)[]>([]);
	const email = `${ROLES[role].toLowerCase()}@example.com`;
	const onKey = (e: KeyboardEvent) => {
		const last = ROLES.length - 1;
		const next =
			e.key === "ArrowRight"
				? (role + 1) % ROLES.length
				: e.key === "ArrowLeft"
					? (role + last) % ROLES.length
					: e.key === "Home"
						? 0
						: e.key === "End"
							? last
							: -1;
		if (next < 0) return;
		e.preventDefault();
		setRole(next);
		refs.current[next]?.focus();
	};
	return (
		<div className="min-w-0 px-4 py-8 sm:px-6 lg:py-12">
			<h2 className="text-sm font-semibold">{t.title}</h2>
			<div
				role="tablist"
				aria-label={t.tablistLabel}
				className="mt-4 flex border border-band-line"
			>
				{ROLES.map((r, i) => (
					<button
						key={r}
						ref={(el) => {
							refs.current[i] = el;
						}}
						type="button"
						role="tab"
						id={`tab-${r}`}
						aria-selected={role === i}
						aria-controls="demo-panel"
						tabIndex={role === i ? 0 : -1}
						onClick={() => setRole(i)}
						onKeyDown={onKey}
						className={`min-h-11 flex-1 border-b-2 text-sm font-medium transition-colors duration-150 ${
							role === i
								? "border-accent bg-band-raised text-on-band-strong"
								: "border-transparent text-on-band-2 hover:bg-band-raised"
						}`}
					>
						{r}
					</button>
				))}
			</div>
			<div
				role="tabpanel"
				id="demo-panel"
				aria-labelledby={`tab-${ROLES[role]}`}
				className="mt-2 scroll-mt-14"
			>
				<DemoRow label={t.email} value={email} t={t} />
				<DemoRow label={t.password} value={PASSWORD} t={t} />
			</div>
			<a
				href={DEMO_URL}
				{...EXT}
				className={`${btn} ${darkBtn} mt-5 min-h-11 px-4`}
			>
				{t.open} ↗
			</a>
		</div>
	);
}

function CliBlock({
	title,
	label,
	lines,
}: {
	title: string;
	label: string;
	lines: string[];
}) {
	return (
		<div className="mt-4 first:mt-0">
			<h3 className="text-sm font-semibold">{title}</h3>
			<section
				// biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region must be keyboard reachable
				tabIndex={0}
				aria-label={`${label} ${title}`}
				className="mt-2 overflow-x-auto border border-band-line bg-band-code p-4"
			>
				<pre className="font-mono text-xs leading-relaxed text-on-band">
					{lines.map((c) => (
						<span
							key={c}
							className={`block ${c.startsWith("#") ? "text-on-band-3" : ""}`}
						>
							{c.startsWith("#") ? null : (
								<span className="select-none text-on-band-3">$ </span>
							)}
							{c}
						</span>
					))}
				</pre>
			</section>
		</div>
	);
}

function SelfHost({ t, copy }: { t: Dict["selfHost"]; copy: Dict["demo"] }) {
	return (
		<div className="min-w-0 px-4 py-8 sm:px-6 lg:py-12">
			<div className="flex items-center justify-between gap-3">
				<h2 className="text-sm font-semibold">{t.title}</h2>
				<CopyButton
					text={[...t.setup, ...t.deploy].join("\n")}
					label={t.copyAll}
					t={copy}
				/>
			</div>
			<CliBlock title={t.setupTitle} label={t.commands} lines={t.setup} />
			<CliBlock title={t.deployTitle} label={t.commands} lines={t.deploy} />
			<a
				href={DEPLOY_URL}
				{...EXT}
				className={`${btn} ${darkBtn} mt-5 min-h-11 px-4`}
			>
				{t.button} ↗
			</a>
		</div>
	);
}

function TechBand({ t }: { t: Dict }) {
	return (
		<section className="on-dark border-band-edge bg-band dark:border-t text-on-band">
			<dl className="grid grid-cols-1 border-b border-band-line sm:grid-cols-2 lg:grid-cols-3">
				{t.tech.map((a) => (
					<div
						key={a.name}
						className="flex flex-col gap-1 border-b border-band-line px-4 py-4 last:border-b-0 sm:border-r sm:px-6 sm:[&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:[&:nth-child(3n)]:border-r-0"
					>
						<dt className="font-mono text-sm font-semibold">{a.name}</dt>
						<dd className="text-sm text-on-band-2">{a.body}</dd>
					</div>
				))}
			</dl>
			<div
				id="self-host"
				className="grid scroll-mt-14 grid-cols-[minmax(0,1fr)] divide-y divide-band-line border-b border-band-line lg:grid-cols-2 lg:divide-x lg:divide-y-0"
			>
				<Tabs t={t.demo} />
				<SelfHost t={t.selfHost} copy={t.demo} />
			</div>
			<div className="px-4 py-8 sm:px-6 lg:py-12">
				<h2 className="text-sm font-semibold">{t.cta.title}</h2>
				<p className="mt-2 text-sm text-on-band-2">{t.cta.body}</p>
				<div className="mt-5 flex flex-wrap gap-3">
					<a
						href={DEMO_URL}
						{...EXT}
						className={`${btn} min-h-11 bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover`}
					>
						{t.cta.demo}
					</a>
					<a
						href={REPO_URL}
						{...EXT}
						className={`${btn} min-h-11 border border-band-line-2 px-4 text-on-band-soft hover:bg-band-hover`}
					>
						{t.cta.repo}
					</a>
					<a
						href="#self-host"
						className={`${btn} min-h-11 border border-band-line-2 px-4 text-on-band-soft hover:bg-band-hover`}
					>
						{t.cta.selfHost}
					</a>
				</div>
			</div>
		</section>
	);
}

const footLink =
	"inline-flex min-h-11 items-center gap-1 text-on-band-soft underline-offset-4 hover:text-on-band-strong hover:underline";

function Footer({ t, lang }: { t: Dict; lang: Lang }) {
	return (
		<footer className="on-dark border-t border-band-line bg-band text-sm text-on-band-2">
			<div className="grid gap-6 px-4 py-8 sm:px-6 md:grid-cols-3">
				<div className="flex flex-col gap-1">
					<p className="inline-flex items-center gap-2 font-mono text-sm font-semibold text-on-band">
						<img src="/logo.svg" alt="" className="h-5 w-5" />
						{t.footer.business}
					</p>
					<p className="font-mono text-xs text-on-band-2">lokakas.id</p>
					<p className="font-mono text-xs text-on-band-3">{t.footer.version}</p>
				</div>
				<nav
					aria-label={t.footer.legalLabel}
					className="grid grid-cols-2 gap-x-4 sm:max-w-sm md:max-w-none"
				>
					<a href={pathFor(lang, "privacy")} className={footLink}>
						{t.footer.privacy}
					</a>
					<a href={DEMO_URL} {...EXT} className={footLink}>
						{t.nav.demo} ↗
					</a>
					<a href={pathFor(lang, "terms")} className={footLink}>
						{t.footer.terms}
					</a>
					<a href={REPO_URL} {...EXT} className={footLink}>
						{t.nav.repo} ↗
					</a>
				</nav>
				<div className="flex flex-col items-start md:items-end">
					<p className="font-mono text-xs uppercase tracking-widest text-on-band-3">
						{t.footer.contact}
					</p>
					<a
						href={`mailto:${EMAIL}`}
						className="inline-flex min-h-11 items-center text-on-band-soft underline underline-offset-4 hover:text-on-band-strong"
					>
						{t.footer.email}
					</a>
				</div>
			</div>
			<div className="flex flex-col gap-1 border-t border-band-line px-4 py-3 text-xs text-on-band-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
				<p>© {t.footer.business}</p>
				<p>
					{t.footer.madeBy}{" "}
					<a
						href={MAKER_URL}
						{...EXT}
						className="inline-flex min-h-11 items-center font-mono text-on-band-soft underline underline-offset-4 hover:text-on-band-strong sm:min-h-0"
					>
						agprastyo.com ↗
					</a>
				</p>
			</div>
		</footer>
	);
}

function LegalPage({ doc, legal }: { doc: Doc; legal: Legal }) {
	return (
		<article className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
			<h1 className="text-3xl font-medium tracking-[-0.03em] text-ink sm:text-4xl">
				{doc.title}
			</h1>
			<p className="mt-2 font-mono text-xs text-ink-2">
				{legal.updatedLabel}: {legal.updated}
			</p>
			<p className="mt-6 text-sm text-ink">{doc.intro}</p>
			{doc.sections.map((s) => (
				<section key={s.h} className="mt-8">
					<h2 className="text-base font-semibold text-ink">{s.h}</h2>
					{s.p.map((p) => (
						<p key={p} className="mt-2 text-sm text-ink-2">
							{p}
						</p>
					))}
					{s.ul.length > 0 && (
						<ul className="mt-2 list-disc pl-5 text-sm text-ink-2">
							{s.ul.map((li) => (
								<li key={li} className="mt-1">
									{li}
								</li>
							))}
						</ul>
					)}
				</section>
			))}
		</article>
	);
}

function NotFound({ t, lang }: { t: Dict["notFound"]; lang: Lang }) {
	return (
		<section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
			<h1 className="text-3xl font-medium tracking-[-0.03em] text-ink">
				{t.title}
			</h1>
			<p className="mt-2 text-sm text-ink-2">{t.body}</p>
			<a
				href={pathFor(lang)}
				className={`${btn} mt-6 min-h-11 bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover`}
			>
				{t.home}
			</a>
		</section>
	);
}

export default function App() {
	const route = routeFromPath();
	const { lang, page } = route;
	const t = dict[lang];
	const [dark, toggle] = useDark();
	useHead(route, t);
	return (
		<>
			<TopBar lang={lang} page={page} t={t} dark={dark} onToggle={toggle} />
			<main>
				{page === "home" ? (
					<>
						<Hero t={t} />
						<Benefits t={t.benefits} />
						<SpecStrip specs={t.specs} />
						<Pricing t={t.pricing} />
						<Faq t={t.faq} />
						<TechBand t={t} />
					</>
				) : page === "notFound" ? (
					<NotFound t={t.notFound} lang={lang} />
				) : (
					<LegalPage doc={t.legal[page]} legal={t.legal} />
				)}
			</main>
			<Footer t={t} lang={lang} />
		</>
	);
}

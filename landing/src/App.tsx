import type { KeyboardEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { type Dict, dict, type Lang } from "./i18n.ts";
import type { Doc, Legal } from "./legal.ts";

const ORIGIN = "https://lokakas.id";
const DEMO_URL = import.meta.env.VITE_DEMO_URL || "https://app.lokakas.id";
const REPO_URL = "https://github.com/agpprastyo/lokakas";
const ROLES = ["Admin", "Manager", "Cashier"] as const;
// Public on purpose: the production instance is a demo.
const PASSWORD = "passwordrahasia";
const DEPLOY_URL =
	"https://deploy.workers.cloudflare.com/?url=https://github.com/agpprastyo/lokakas";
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

function nextTabIndex(e: KeyboardEvent, cur: number, len: number) {
	if (e.key === "ArrowRight" || e.key === "ArrowDown") return (cur + 1) % len;
	if (e.key === "ArrowLeft" || e.key === "ArrowUp")
		return (cur + len - 1) % len;
	if (e.key === "Home") return 0;
	if (e.key === "End") return len - 1;
	return -1;
}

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

const btn =
	"inline-flex min-h-11 items-center justify-center gap-1.5 rounded-none px-4 text-sm font-medium transition-colors duration-150";
const accentBtn = `${btn} bg-accent font-semibold text-on-accent hover:bg-accent-hover`;
const outlineBtn = `${btn} border border-ink text-ink hover:bg-inverse hover:text-on-inverse`;
const subtleBtn = `${btn} border border-hairline bg-paper text-ink hover:bg-raised`;
const cardCls = "min-w-0 border border-hairline bg-raised p-5 sm:p-6";

function Acc({
	title,
	summaryCls = "px-4 py-3",
	children,
}: {
	title: string;
	summaryCls?: string;
	children: ReactNode;
}) {
	return (
		<details className="acc">
			<summary
				className={`flex min-h-11 cursor-pointer items-center justify-between gap-4 text-sm font-medium text-ink transition-colors duration-150 hover:bg-raised ${summaryCls}`}
			>
				<span>{title}</span>
				<span
					aria-hidden="true"
					className="chev shrink-0 font-mono text-xs text-ink-2 transition-transform duration-150"
				>
					▾
				</span>
			</summary>
			{children}
		</details>
	);
}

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
	const links = [
		{ href: `${pathFor(lang)}#preview`, label: t.nav.preview },
		{ href: `${pathFor(lang)}#pricing`, label: t.nav.pricing },
		{ href: `${pathFor(lang)}#self-host`, label: t.nav.selfHost },
		{ href: `${pathFor(lang)}#faq`, label: t.nav.faq },
	];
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
				<span className="hidden text-xs font-medium text-ink-2 lg:block">
					{t.nav.tagline}
				</span>
				<nav className="hidden items-center gap-x-4 md:flex">
					{langNav}
					<button
						type="button"
						onClick={onToggle}
						className={`${navLink} cursor-pointer`}
					>
						{dark ? t.nav.themeToLight : t.nav.themeToDark}
					</button>
					{links.map((item) => (
						<a key={item.href} href={item.href} className={navLink}>
							{item.label}
						</a>
					))}
					<a href={DEMO_URL} {...EXT} className={accentBtn}>
						{t.nav.demo} ↗
					</a>
				</nav>
				<div className="flex items-center gap-2 md:hidden">
					<a href={DEMO_URL} {...EXT} className={accentBtn}>
						{t.nav.demo} ↗
					</a>
					<button
						type="button"
						aria-expanded={menuOpen}
						aria-controls="mobile-nav"
						onClick={() => setMenuOpen((o) => !o)}
						className={`${subtleBtn} min-w-11 cursor-pointer px-3`}
					>
						{menuOpen ? t.nav.closeMenu : t.nav.menu}
					</button>
				</div>
			</div>
			{menuOpen && (
				<nav
					id="mobile-nav"
					aria-label={t.nav.menu}
					className="panel-enter flex flex-col border-t border-hairline bg-paper px-4 pb-3 pt-1 md:hidden"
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
					{links.map((item) => (
						<a
							key={item.href}
							href={item.href}
							onClick={() => setMenuOpen(false)}
							className="inline-flex min-h-11 items-center border-b border-hairline text-sm font-medium text-ink"
						>
							{item.label}
						</a>
					))}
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
	method,
	onMethod,
	status,
	feedKey,
	onPrint,
}: {
	t: Dict["workbench"];
	lines: Line[];
	total: number;
	method: number;
	onMethod: (i: number) => void;
	status: string;
	feedKey: number;
	onPrint: () => void;
}) {
	return (
		<div className="flex flex-col items-center gap-5">
			<fieldset className="inline-flex border border-hairline bg-panel p-1">
				<legend className="sr-only">{t.payLabel}</legend>
				{t.methods.map((m, i) => (
					<button
						key={m}
						type="button"
						aria-pressed={method === i}
						onClick={() => onMethod(i)}
						className={`min-h-11 cursor-pointer px-4 text-xs font-medium transition-colors duration-150 ${
							method === i
								? "bg-raised font-semibold text-ink"
								: "text-ink-2 hover:text-ink"
						}`}
					>
						{m}
					</button>
				))}
			</fieldset>
			<div
				key={feedKey}
				className={`receipt-zigzag w-full max-w-[272px] border border-hairline bg-receipt px-4 pb-6 pt-5 font-mono text-xs leading-snug text-receipt-ink ${
					feedKey > 0 ? "receipt-feed" : ""
				}`}
			>
				<p className="text-center font-semibold">{t.shop}</p>
				<p className="mt-2 flex justify-between text-receipt-ink-2">
					<span>{t.sample}</span>
					<span>
						{t.cashier} · {t.methods[method]}
					</span>
				</p>
				<hr className="my-2 border-t border-dashed border-receipt-ink" />
				{lines.length === 0 ? (
					<p className="py-3 text-center text-receipt-ink-2">{t.empty}</p>
				) : (
					<ul>
						{lines.map((l) => (
							<li key={l.name} className="receipt-line mb-1">
								<div className="font-medium">{l.name}</div>
								<div className="flex justify-between tabular-nums text-receipt-ink-2">
									<span>
										{l.qty} × {l.price.toLocaleString("id-ID")}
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
					className="flex justify-between font-semibold tabular-nums"
				>
					<span>{t.total}</span>
					<span>{rupiah(total)}</span>
				</p>
				<p className="mt-3 text-center text-receipt-ink-2">{t.thanks}</p>
			</div>
			<button
				type="button"
				onClick={onPrint}
				className={`${btn} cursor-pointer bg-inverse text-on-inverse hover:bg-inverse-hover`}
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
	const [qty, setQty] = useState<Record<string, number>>({
		[t.items[0].name]: 1,
	});
	const [method, setMethod] = useState(0);
	const [status, setStatus] = useState("");
	const [feedKey, setFeedKey] = useState(0);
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
	const print = () => {
		if (lines.length === 0) {
			setStatus(t.printEmpty);
			return;
		}
		setFeedKey((k) => k + 1);
		setStatus(t.printed);
	};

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
						className={`${outlineBtn} cursor-pointer`}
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
									className="flex min-h-32 w-full cursor-pointer flex-col justify-between p-3 text-left transition-colors duration-150 hover:bg-raised active:bg-pressed sm:min-h-36"
								>
									<span className="text-xs text-ink-2">{p.cat}</span>
									<span className="mt-4 block pr-12">
										<span className="block text-sm font-semibold leading-tight text-ink sm:text-base">
											{p.name}
										</span>
										<span className="mt-1 block font-mono text-sm tabular-nums text-ink">
											{rupiah(p.price)}
										</span>
									</span>
								</button>
								<span
									aria-hidden="true"
									className={`pointer-events-none absolute right-2 top-2 min-w-6 border px-1 text-center font-mono text-xs tabular-nums transition-colors duration-150 ${
										n
											? "border-accent bg-accent font-semibold text-on-accent"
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
									className="absolute bottom-2 right-2 inline-flex size-11 cursor-pointer items-center justify-center border border-ink bg-paper font-mono text-sm text-ink transition-colors duration-150 hover:bg-inverse hover:text-on-inverse disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-paper disabled:hover:text-ink"
								>
									-
								</button>
							</div>
						);
					})}
				</div>
			</div>
			<div className="border-t border-hairline bg-paper px-4 py-8 sm:px-6 lg:col-span-5 lg:border-l lg:border-t-0 lg:px-10 lg:py-10">
				<Receipt
					t={t}
					lines={lines}
					total={total}
					method={method}
					onMethod={setMethod}
					status={status}
					feedKey={feedKey}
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
				<div className="px-4 pb-8 pt-10 sm:px-6 sm:pt-14 lg:col-span-8 lg:pb-14 lg:pt-20">
					<h1 className="text-4xl font-medium leading-[1.02] tracking-[-0.04em] text-ink sm:text-5xl lg:text-6xl">
						{t.hero.title}
					</h1>
				</div>
				<div className="flex flex-col justify-end gap-6 border-t border-hairline px-4 py-8 sm:px-6 lg:col-span-4 lg:border-l lg:border-t-0">
					<p className="text-base text-ink-2">{t.hero.lead}</p>
					<div className="flex flex-wrap gap-3">
						<a href={DEMO_URL} {...EXT} className={accentBtn}>
							{t.hero.demo} ↗
						</a>
						<a href="#self-host" className={outlineBtn}>
							{t.hero.selfHost} ↓
						</a>
					</div>
				</div>
			</div>
			<Workbench t={t.workbench} />
		</section>
	);
}

function Showcase({ t }: { t: Dict["showcase"] }) {
	const [active, setActive] = useState(0);
	const refs = useRef<(HTMLButtonElement | null)[]>([]);
	const screen = t.screens[active];

	const onKey = (e: KeyboardEvent) => {
		const next = nextTabIndex(e, active, t.screens.length);
		if (next < 0) return;
		e.preventDefault();
		setActive(next);
		refs.current[next]?.focus();
	};

	return (
		<section
			id="preview"
			className="reveal grid scroll-mt-14 border-b border-hairline lg:grid-cols-12"
		>
			<div className="flex flex-col justify-between gap-6 px-4 py-8 sm:px-6 lg:col-span-4">
				<div>
					<h2 className="text-base font-semibold text-ink">{t.title}</h2>
					<p className="mt-2 text-sm text-ink-2">{t.lead}</p>
				</div>
				<div
					role="tablist"
					aria-label={t.tablistLabel}
					className="flex flex-col border border-hairline bg-paper"
				>
					{t.screens.map((s, i) => (
						<button
							key={s.id}
							ref={(el) => {
								refs.current[i] = el;
							}}
							type="button"
							role="tab"
							id={`preview-tab-${s.id}`}
							aria-selected={active === i}
							aria-controls="preview-panel"
							tabIndex={active === i ? 0 : -1}
							onClick={() => setActive(i)}
							onKeyDown={onKey}
							className={`min-h-11 cursor-pointer border-b border-hairline px-4 py-3 text-left text-sm transition-colors duration-150 last:border-b-0 ${
								active === i
									? "border-l-2 border-l-accent bg-raised font-semibold text-ink"
									: "text-ink-2 hover:bg-panel hover:text-ink"
							}`}
						>
							{s.tab}
						</button>
					))}
				</div>
				<p className="text-sm text-ink-2">{screen.caption}</p>
			</div>
			<div
				role="tabpanel"
				id="preview-panel"
				aria-labelledby={`preview-tab-${screen.id}`}
				className="border-t border-hairline bg-panel p-4 sm:p-6 lg:col-span-8 lg:border-l lg:border-t-0 lg:p-8"
			>
				<figure
					key={screen.id}
					className="panel-enter border border-hairline bg-raised"
				>
					<div className="flex items-center justify-between border-b border-hairline bg-panel px-3 py-2 font-mono text-xs text-ink-2">
						<span>lokakas · {screen.tab}</span>
						<span>Web CE</span>
					</div>
					<img
						src={screen.src}
						alt={screen.caption}
						width={1200}
						height={750}
						loading="lazy"
						decoding="async"
						className="block h-auto w-full"
					/>
				</figure>
			</div>
		</section>
	);
}

function Benefits({ t }: { t: Dict["benefits"] }) {
	return (
		<section className="reveal grid border-b border-hairline lg:grid-cols-12">
			<div className="flex flex-col items-start gap-4 px-4 py-8 sm:px-6 lg:col-span-4">
				<h2 className="text-base font-semibold text-ink">{t.title}</h2>
				<p className="text-sm text-ink-2">{t.lead}</p>
				<a href={DEMO_URL} {...EXT} className={accentBtn}>
					{t.demo} ↗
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

function CloudflareStrip({ items }: { items: Dict["cloudflare"] }) {
	return (
		<section className="reveal grid grid-cols-1 gap-px border-b border-hairline bg-hairline sm:grid-cols-2 lg:grid-cols-4">
			{items.map((s) => (
				<div key={s.title} className="bg-panel px-4 py-6 sm:px-6 sm:py-8">
					<h2 className="text-sm font-semibold text-ink">{s.title}</h2>
					<p className="mt-2 text-sm text-ink-2">{s.body}</p>
				</div>
			))}
		</section>
	);
}

function Pricing({ t }: { t: Dict["pricing"] }) {
	return (
		<section
			id="pricing"
			className="reveal grid scroll-mt-14 border-b border-hairline lg:grid-cols-12"
		>
			<h2 className="px-4 py-6 text-base font-semibold text-ink sm:px-6 sm:py-8 lg:col-span-4">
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
						<li key={i} className="mt-1">
							{i}
						</li>
					))}
				</ul>
				<p className="max-w-3xl text-xs text-ink-2">{t.note}</p>
				<div className="flex flex-wrap gap-3">
					<a href={DEMO_URL} {...EXT} className={accentBtn}>
						{t.demo} ↗
					</a>
					<a href="#self-host" className={outlineBtn}>
						{t.selfHost} ↓
					</a>
				</div>
			</div>
		</section>
	);
}

function Faq({ t }: { t: Dict["faq"] }) {
	return (
		<section
			id="faq"
			className="reveal grid scroll-mt-14 border-b border-hairline lg:grid-cols-12"
		>
			<h2 className="px-4 py-6 text-base font-semibold text-ink sm:px-6 sm:py-8 lg:col-span-4">
				{t.title}
			</h2>
			<div className="divide-y divide-hairline border-t border-hairline lg:col-span-8 lg:border-l lg:border-t-0">
				{t.items.map((i) => (
					<Acc key={i.q} title={i.q} summaryCls="px-4 py-3 sm:px-6">
						<p className="max-w-3xl px-4 pb-4 text-sm text-ink-2 sm:px-6">
							{i.a}
						</p>
					</Acc>
				))}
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
				className={`${subtleBtn} shrink-0 cursor-pointer px-3`}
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
		<div className="flex items-center justify-between gap-3 border-b border-hairline py-3">
			<div className="min-w-0">
				<div className="text-xs text-ink-2">{label}</div>
				<div className="break-all font-mono text-sm text-ink">{value}</div>
			</div>
			<CopyButton text={value} label={label} t={t} />
		</div>
	);
}

function DemoTabs({ t }: { t: Dict["demo"] }) {
	const [role, setRole] = useState(0);
	const refs = useRef<(HTMLButtonElement | null)[]>([]);
	const email = `${ROLES[role].toLowerCase()}@example.com`;
	const onKey = (e: KeyboardEvent) => {
		const next = nextTabIndex(e, role, ROLES.length);
		if (next < 0) return;
		e.preventDefault();
		setRole(next);
		refs.current[next]?.focus();
	};
	return (
		<div className={cardCls}>
			<h2 className="text-base font-semibold text-ink">{t.title}</h2>
			<div
				role="tablist"
				aria-label={t.tablistLabel}
				className="mt-4 flex border border-hairline bg-panel"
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
						className={`min-h-11 flex-1 cursor-pointer border-b-2 text-sm font-medium transition-colors duration-150 ${
							role === i
								? "border-accent bg-raised font-semibold text-ink"
								: "border-transparent text-ink-2 hover:text-ink"
						}`}
					>
						{r}
					</button>
				))}
			</div>
			<div
				key={role}
				role="tabpanel"
				id="demo-panel"
				aria-labelledby={`tab-${ROLES[role]}`}
				className="panel-enter mt-2 scroll-mt-14"
			>
				<DemoRow label={t.email} value={email} t={t} />
				<DemoRow label={t.password} value={PASSWORD} t={t} />
			</div>
			<a href={DEMO_URL} {...EXT} className={`${accentBtn} mt-5`}>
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
			<h3 className="text-xs font-semibold text-ink">{title}</h3>
			<section
				// biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region must be keyboard reachable
				tabIndex={0}
				aria-label={`${label} ${title}`}
				className="mt-2 overflow-x-auto border border-hairline bg-panel p-4"
			>
				<pre className="font-mono text-xs leading-relaxed text-ink">
					{lines.map((c) => (
						<span key={c} className="block">
							<span className="select-none text-ink-2">$ </span>
							{c}
						</span>
					))}
				</pre>
			</section>
		</div>
	);
}

function SelfHostCard({
	t,
	copy,
}: {
	t: Dict["selfHost"];
	copy: Dict["demo"];
}) {
	return (
		<div className={cardCls}>
			<h2 className="text-base font-semibold text-ink">{t.title}</h2>
			<p className="mt-2 text-sm text-ink-2">{t.lead}</p>
			<ol className="mt-4 flex flex-col gap-2 border-y border-hairline py-4 text-sm text-ink">
				{t.steps.map((step, i) => (
					<li key={step} className="flex gap-3">
						<span className="font-mono text-xs font-semibold text-ink-2">
							0{i + 1}
						</span>
						<span>{step}</span>
					</li>
				))}
			</ol>
			<div className="mt-5 flex flex-wrap gap-3">
				<a href={DEPLOY_URL} {...EXT} className={accentBtn}>
					{t.button} ↗
				</a>
				<a href={SELF_HOST_URL} {...EXT} className={outlineBtn}>
					{t.guide} ↗
				</a>
			</div>
			<div className="mt-5 divide-y divide-hairline border border-hairline bg-paper">
				<Acc title={t.cliToggle}>
					<div className="border-t border-hairline bg-raised p-4">
						<div className="mb-3 flex justify-end">
							<CopyButton
								text={[...t.setup, ...t.deploy].join("\n")}
								label={t.copyAll}
								t={copy}
							/>
						</div>
						<CliBlock title={t.setupTitle} label={t.commands} lines={t.setup} />
						<CliBlock
							title={t.deployTitle}
							label={t.commands}
							lines={t.deploy}
						/>
					</div>
				</Acc>
				<Acc title={t.stackToggle}>
					<dl className="grid grid-cols-1 divide-y divide-hairline border-t border-hairline bg-raised sm:grid-cols-2">
						{t.stack.map((a) => (
							<div key={a.name} className="px-4 py-3">
								<dt className="font-mono text-xs font-semibold text-ink">
									{a.name}
								</dt>
								<dd className="mt-1 text-xs text-ink-2">{a.body}</dd>
							</div>
						))}
					</dl>
				</Acc>
			</div>
		</div>
	);
}

function SelfHostSection({ t }: { t: Dict }) {
	return (
		<section
			id="self-host"
			className="reveal scroll-mt-14 border-b border-hairline bg-panel px-4 py-8 sm:px-6 lg:py-12"
		>
			<div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
				<DemoTabs t={t.demo} />
				<SelfHostCard t={t.selfHost} copy={t.demo} />
			</div>
		</section>
	);
}

function ClosingCta({ t }: { t: Dict["cta"] }) {
	return (
		<section className="reveal border-b border-hairline bg-paper px-4 py-10 sm:px-6 lg:py-12">
			<h2 className="text-base font-semibold text-ink">{t.title}</h2>
			<p className="mt-2 max-w-2xl text-sm text-ink-2">{t.body}</p>
			<div className="mt-5 flex flex-wrap gap-3">
				<a href={DEMO_URL} {...EXT} className={accentBtn}>
					{t.demo} ↗
				</a>
				<a href={DEPLOY_URL} {...EXT} className={outlineBtn}>
					{t.deploy} ↗
				</a>
				<a href={REPO_URL} {...EXT} className={subtleBtn}>
					{t.repo} ↗
				</a>
			</div>
		</section>
	);
}

const footLink =
	"inline-flex min-h-11 items-center gap-1 text-ink underline-offset-4 hover:underline";

function Footer({ t, lang }: { t: Dict; lang: Lang }) {
	return (
		<footer className="border-t border-hairline bg-panel text-sm text-ink-2">
			<div className="grid gap-6 px-4 py-8 sm:px-6 md:grid-cols-3">
				<div className="flex flex-col gap-1">
					<p className="inline-flex items-center gap-2 font-mono text-sm font-semibold text-ink">
						<img src="/logo.svg" alt="" className="h-5 w-5" />
						{t.footer.business}
					</p>
					<p className="font-mono text-xs text-ink-2">lokakas.id</p>
					<p className="font-mono text-xs text-ink-2">{t.footer.version}</p>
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
					<p className="text-xs font-semibold text-ink-2">{t.footer.contact}</p>
					<a
						href={`mailto:${EMAIL}`}
						className="inline-flex min-h-11 items-center text-ink underline underline-offset-4 hover:text-ink-2"
					>
						{t.footer.email}
					</a>
				</div>
			</div>
			<div className="flex flex-col gap-1 border-t border-hairline px-4 py-3 text-xs text-ink-2 sm:flex-row sm:items-center sm:justify-between sm:px-6">
				<p>© {t.footer.business}</p>
				<p>
					{t.footer.madeBy}{" "}
					<a
						href={MAKER_URL}
						{...EXT}
						className="inline-flex min-h-11 items-center font-mono text-ink underline underline-offset-4 sm:min-h-0"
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
			<a href={pathFor(lang)} className={`${accentBtn} mt-6`}>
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
						<Showcase t={t.showcase} />
						<Benefits t={t.benefits} />
						<CloudflareStrip items={t.cloudflare} />
						<Pricing t={t.pricing} />
						<Faq t={t.faq} />
						<SelfHostSection t={t} />
						<ClosingCta t={t.cta} />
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

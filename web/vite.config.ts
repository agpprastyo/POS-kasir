import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import type { GetManualChunk } from "rollup";
import { minify } from "terser";
import { defineConfig, type Plugin } from "vite";
import viteTsConfigPaths from "vite-tsconfig-paths";

const FRAMEWORK = new Set([
	"react",
	"react-dom",
	"scheduler",
	"i18next",
	"react-i18next",
	"use-sync-external-store",
]);
let eager: Set<string> | undefined;
let login: Set<string> | undefined;
type Api = Parameters<GetManualChunk>[1];
function reach(
	{ getModuleInfo, getModuleIds }: Api,
	root: (m: string) => boolean,
) {
	const seen = new Set<string>();
	const stack = [...getModuleIds()].filter(root);
	for (let m = stack.pop(); m; m = stack.pop()) {
		if (seen.has(m)) continue;
		seen.add(m);
		stack.push(...(getModuleInfo(m)?.importedIds ?? []));
	}
	return seen;
}
function eagerSet(api: Api) {
	eager ??= reach(api, (m) => !!api.getModuleInfo(m)?.isEntry);
	return eager;
}
function loginSet(api: Api) {
	login ??= reach(api, (m) => /\/login\.tsx\?tsr-split/.test(m));
	return login;
}

// Dead code in the web bundle (#383): zod JSON-schema export, TanStack devtools event client
// (devtools are dev-only), normalize-wheel's browser sniffing (react-easy-crop reads only pixelY).
// ponytail: build-only stubs keyed on exact module paths; drop one when its dependency version
// changes shape or when upstream tree-shakes it. Loud failure is enforced, not assumed: slimDeps
// throws on any Rollup MISSING_EXPORT (a stub missing a name) and on a stub that matched no module
// (stale regex), so a dependency bump breaks the build instead of compiling to `(void 0)()`.
const STUBS: [RegExp, string][] = [
	[
		/\/zod\/v4\/core\/json-schema-processors\.js$/,
		"const f=()=>{throw new Error('toJSONSchema is not bundled')};export const toJSONSchema=f,allProcessors={},aggregateChecks=f,stringProcessor=f,numberProcessor=f,booleanProcessor=f,bigintProcessor=f,symbolProcessor=f,nullProcessor=f,undefinedProcessor=f,voidProcessor=f,neverProcessor=f,anyProcessor=f,unknownProcessor=f,dateProcessor=f,enumProcessor=f,literalProcessor=f,nanProcessor=f,templateLiteralProcessor=f,fileProcessor=f,successProcessor=f,customProcessor=f,functionProcessor=f,transformProcessor=f,mapProcessor=f,setProcessor=f,arrayProcessor=f,objectProcessor=f,unionProcessor=f,intersectionProcessor=f,tupleProcessor=f,recordProcessor=f,nullableProcessor=f,nonoptionalProcessor=f,defaultProcessor=f,prefaultProcessor=f,catchProcessor=f,pipeProcessor=f,readonlyProcessor=f,promiseProcessor=f,optionalProcessor=f,lazyProcessor=f;",
	],
	[
		/\/zod\/v4\/core\/to-json-schema\.js$/,
		"const f=()=>{throw new Error('toJSONSchema is not bundled')};export const initializeContext=f,handleUnrepresentable=f,processSchema=f,process=f,extractDefs=f,finalize=f,createToJSONSchemaMethod=()=>f,createStandardJSONSchemaMethod=()=>f;",
	],
	[
		/\/@tanstack\/devtools-event-client\/dist\/esm\/(index|plugin)\.js$/,
		"export class EventClient{on(){return()=>{}}emit(){}}",
	],
	[
		/\/normalize-wheel\/(index|src\/normalizeWheel)\.js$/,
		"export default function(e){var sX=0,sY=0,pX=0,pY=0;if('detail'in e)sY=e.detail;if('wheelDelta'in e)sY=-e.wheelDelta/120;if('wheelDeltaY'in e)sY=-e.wheelDeltaY/120;if('wheelDeltaX'in e)sX=-e.wheelDeltaX/120;if('axis'in e&&e.axis===e.HORIZONTAL_AXIS){sX=sY;sY=0}pX=sX*10;pY=sY*10;if('deltaY'in e)pY=e.deltaY;if('deltaX'in e)pX=e.deltaX;if((pX||pY)&&e.deltaMode){if(e.deltaMode==1){pX*=40;pY*=40}else{pX*=800;pY*=800}}if(pX&&!sX)sX=pX<1?-1:1;if(pY&&!sY)sY=pY<1?-1:1;return{spinX:sX,spinY:sY,pixelX:pX,pixelY:pY}}",
	],
	// zod's cycle memoizer only serves recursive schemas (z.lazy/z.json), which no schema uses.
	[
		/\/zod\/v4\/core\/memoizer\.js$/,
		"export class $ZodCyclicError extends Error{}export const isRecursiveSchema=()=>false,memoizer=()=>undefined,isBackEdge=()=>false;",
	],
	// form-core only emits devtools events (EventClient is stubbed above) through this throttle.
	[
		/\/@tanstack\/pacer-lite\/dist\/lite-throttler\.js$/,
		"export const liteThrottle=()=>()=>{},LiteThrottler=class{};",
	],
	// Only fetchInfiniteQuery/ensureInfiniteQueryData and InfiniteQueryObserver use it; no app code does.
	[
		/\/@tanstack\/query-core\/build\/modern\/infiniteQueryBehavior\.js$/,
		"const f=()=>{throw new Error('infinite queries are not bundled')};export const infiniteQueryBehavior=f,hasNextPage=f,hasPreviousPage=f;",
	],
	// react-remove-scroll and react-easy-crop use only these four helpers; the full tslib pins its legacy polyfills.
	[
		/\/tslib\/tslib\.es6\.mjs$/,
		"export const __extends=(d,b)=>{Object.setPrototypeOf(d,b);function f(){this.constructor=d}d.prototype=b===null?Object.create(b):(f.prototype=b.prototype,new f)},__assign=Object.assign,__rest=(s,e)=>{var t={};for(var p in s)if(Object.prototype.hasOwnProperty.call(s,p)&&e.indexOf(p)<0)t[p]=s[p];return t},__spreadArray=(a,b)=>a.concat(b);",
	],
	// React 19 ships useSyncExternalStore; the shim only polyfills React < 18 (with-selector requires it).
	[
		/\/use-sync-external-store\/shim\/index\.js$/,
		'module.exports={useSyncExternalStore:require("react").useSyncExternalStore};',
	],
];
// zod's ZodString prototype pins every string-format class and regex. These formats are never
// called (shared/src + web/src use email/regex/trim/min/max and z.iso only; guarded by
// src/lib/zod-formats.test.ts), so drop their methods and let rollup shake the classes.
const ZOD_FORMATS =
	/^ {4}(?:url|jwt|emoji|guid|uuid|uuidv[467]|nanoid|cuid2?|ulid|base64(?:url)?|xid|ksuid|ipv[46]|cidrv[46]|e164|datetime|date|time|duration|lowercase|uppercase)\(params\) \{\n {8}return this\.check\([^\n]*\);\n {4}\},\n/gm;
// ZodType/ZodObject prototype methods nothing calls (guarded by src/lib/build-stubs.test.ts); each
// pins a schema class (intersection, readonly, prefault, ...) or the async/encode machinery.
export const ZOD_UNUSED_METHODS = [
	"with",
	"brand",
	"exactOptional",
	"nonoptional",
	"and",
	"or",
	"prefault",
	"readonly",
	"describe",
	"meta",
	"superRefine",
	"isOptional",
	"isNullable",
	"apply",
	"validate",
	"validateAsync",
	"safeEncode",
	"safeDecode",
	"safeEncodeAsync",
	"safeDecodeAsync",
	"toJSONSchema",
	"exactPartial",
	"required",
	"overwrite",
	"keyof",
	"catchall",
	"passthrough",
	"loose",
	"strip",
	"safeExtend",
	"merge",
	"pick",
	"multipleOf",
	"step",
	"negative",
	"nonpositive",
	"safe",
	"slugify",
];
const ZOD_METHOD_DEFS = new RegExp(
	`^ {4}(?:async )?(?:${ZOD_UNUSED_METHODS.join("|")})\\([^)]*\\) \\{\\n(?: {8}.*\\n)*? {4}\\},\\n`,
	"gm",
);
function slimDeps(): Plugin {
	const used = new Set<RegExp>();
	return {
		name: "slim-deps",
		apply: "build",
		enforce: "pre",
		buildEnd(error) {
			if (error) return;
			const stale = STUBS.filter(([re]) => !used.has(re)).map(([re]) => re);
			if (stale.length)
				this.error(
					`slim-deps: stubs matched no module (dependency moved or changed?): ${stale.join(", ")}`,
				);
		},
		load(id) {
			const stub = STUBS.find(([re]) => re.test(id));
			if (stub) used.add(stub[0]);
			return stub?.[1];
		},
		transform(code, id) {
			// The object-schema JIT fast path (new Function) only mirrors the interpreted parser.
			if (!/\/zod\/v4\/classic\/schemas\.js$/.test(id)) return;
			const jit = "core.$ZodObjectJIT.init(";
			for (const [what, re] of [
				["ZOD_FORMATS", ZOD_FORMATS],
				["ZOD_METHOD_DEFS", ZOD_METHOD_DEFS],
				["$ZodObjectJIT", jit],
			] as const)
				if (typeof re === "string" ? !code.includes(re) : code.search(re) < 0)
					this.error(
						`slim-deps: ${what} matched nothing in zod (dependency changed?)`,
					);
			return code
				.replace(ZOD_FORMATS, "")
				.replace(ZOD_METHOD_DEFS, "")
				.replace(jit, "core.$ZodObject.init(");
		},
	};
}

// Emits /sw.js with the precache list. Heavy lazy chunks (charts, reports) and non-woff2 fonts stay
// out of the precache; the SW caches them on first use.
function offlineShell(): Plugin {
	return {
		name: "offline-shell",
		apply: "build",
		async generateBundle(_, bundle) {
			const html = bundle["index.html"];
			const assets = Object.keys(bundle).filter(
				(f) =>
					f !== "index.html" &&
					!/^assets\/(charts|route-reports)-|\.woff$/.test(f),
			);
			const version = createHash("sha1")
				.update(assets.join())
				.update(html && "source" in html ? String(html.source) : "")
				.digest("hex")
				.slice(0, 10);
			const src = readFileSync(new URL("./sw/sw.js", import.meta.url), "utf8")
				.replace("__VERSION__", version)
				.replace(
					'["__ASSETS__"]',
					JSON.stringify(assets.map((f) => f.slice(7))),
				);
			const { code } = await minify(src, {
				compress: { passes: 3, toplevel: true },
				mangle: { toplevel: true },
			});
			this.emitFile({ type: "asset", fileName: "sw.js", source: code });
		},
	};
}

const CHARTS = /\/DashboardCharts\.tsx$|\/ui\/charts\.tsx$/;

// App version (#341): deploy injects VITE_APP_VERSION from the `v*` tag (or
// `dev` on staging); local builds fall back to this package's synced version.
// ponytail: no git-describe derivation — env/package.json is enough until a
// build must self-describe a checkout with neither.
const pkgVersion = (
	JSON.parse(
		readFileSync(new URL("./package.json", import.meta.url), "utf8"),
	) as { version?: string }
).version;
const appVersion = process.env.VITE_APP_VERSION || pkgVersion || "dev";

const config = defineConfig({
	base: "/",
	define: {
		"import.meta.env.VITE_APP_VERSION": JSON.stringify(appVersion),
	},
	plugins: [
		viteTsConfigPaths({
			projects: ["./tsconfig.json"],
		}),
		TanStackRouterVite({ autoCodeSplitting: true }),
		tailwindcss(),
		viteReact(),
		offlineShell(),
		slimDeps(),
	],
	build: {
		minify: process.env.FAST_BUILD ? "esbuild" : "terser",
		terserOptions: {
			compress: { passes: 5, pure_getters: true, toplevel: true },
			mangle: { toplevel: true },
			format: { comments: false },
		},
		rollupOptions: {
			onwarn(warning, warn) {
				if (warning.code === "MISSING_EXPORT")
					throw new Error(`${warning.message} (incomplete build stub?)`);
				warn(warning);
			},
			output: {
				manualChunks: (id, api) => {
					if (id.includes("node_modules")) {
						const pkg = id.split("node_modules/").pop()?.split("/");
						const name = pkg?.[0]?.startsWith("@")
							? `${pkg[0]}/${pkg[1]}`
							: pkg?.[0];
						if (name && FRAMEWORK.has(name)) return "vendor-framework";
					}
					if (id.startsWith("\0"))
						return id.includes("commonjsHelpers")
							? "vendor-framework"
							: undefined;
					if (eagerSet(api).has(id)) return "main";
					if (/\/node_modules\/sonner\/|\/ui\/sonner\.tsx$/.test(id))
						return "toast";
					if (id.includes("/src/offline/")) return "offline";
					if (/\/locales\/en\.json$/.test(id)) return "locale-en";
					if (loginSet(api).has(id)) return;
					if (CHARTS.test(id)) return "charts";
					if (/_dashboard\.reports|\/components\/reports\//.test(id))
						return "route-reports";
					return "app";
				},
			},
		},
	},
	server: {
		fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] },
		proxy: {
			"/api": { target: "http://localhost:8787", ws: true },
			"/healthz": "http://localhost:8787",
		},
	},
});

export default config;

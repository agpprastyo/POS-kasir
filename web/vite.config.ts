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
// (devtools are dev-only), recharts' d3-scale namespace (only band/linear/point are reachable: no
// `scale` prop is set; their d3-interpolate/d3-format/d3-color deps are stubbed), normalize-wheel's browser sniffing (react-easy-crop reads only pixelY).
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
	[
		/\/victory-vendor\/es\/d3-scale\.js$/,
		"export{scaleBand,scaleLinear,scalePoint}from'd3-scale';",
	],
	// Scale ranges are pixel numbers and no tickFormat is called, so d3-scale's color/format
	// dependencies are dead weight.
	[
		/\/d3-interpolate\/src\/index\.js$/,
		"const n=(a,b)=>(a=+a,b=+b,t=>a*(1-t)+b*t),r=(a,b)=>(a=+a,b=+b,t=>Math.round(a*(1-t)+b*t));export{n as interpolate,n as interpolateNumber,r as interpolateRound};export const piecewise=()=>{throw new Error('piecewise is not bundled')};",
	],
	// react-day-picker builds TZDate only when its `timeZone` prop is set; Calendar never sets it.
	[
		/\/@date-fns\/tz\/index\.js$/,
		"export class TZDate extends Date{static tz(){throw new Error('timeZone is not bundled')}constructor(...a){if(typeof a[a.length-1]=='string')throw new Error('timeZone is not bundled');super(...a)}}",
	],
	// The pickers only format dates (format/localize/formatLong); locale parse and relative-time
	// tables are never reached.
	[
		/\/date-fns\/locale\/(en-US|id)\/_lib\/(match|formatDistance|formatRelative)\.js$/,
		"export const match={},formatDistance=()=>'',formatRelative=()=>'';",
	],
	// No recursive zod schemas (z.lazy/getters) exist: the cycle-aware memoizer is dead weight.
	[
		/\/zod\/v4\/core\/memoizer\.js$/,
		"export class $ZodCyclicError extends Error{}export const memoizer=()=>undefined,isRecursiveSchema=()=>false,isBackEdge=()=>false;",
	],
	// format() is only called with y/M/L/d/E/c tokens (picker values, DayPicker labels incl. PPPP); an unknown
	// token throws in format.js. The Q/w/h/... formatters and their week-year helpers drop out.
	[
		/\/date-fns\/_lib\/format\/formatters\.js$/,
		"import{lightFormatters as l}from'./lightFormatters.js';import{addLeadingZeros as z}from'../addLeadingZeros.js';const W=t=>t.length<4?'abbreviated':t.length==5?'narrow':t.length==6?'short':'wide';const D=(d,t,o,c)=>o.day(d.getDay(),{width:W(t),context:c});const M=(c)=>(d,t,o)=>{const m=d.getMonth();return t.length<3?l.M(d,t.length==1?'M':'MM'):o.month(m,{width:t.length==3?'abbreviated':t.length==5?'narrow':'wide',context:c})};export const formatters={y:l.y,d:(d,t,o)=>t=='do'?o.ordinalNumber(d.getDate(),{unit:'date'}):l.d(d,t),M:M('formatting'),L:M('standalone'),E:(d,t,o)=>D(d,t,o,'formatting'),c:(d,t,o,p)=>{const k=(d.getDay()-p.weekStartsOn+8)%7||7;return t=='c'?String(k):t=='cc'?z(k,2):D(d,t,o,'standalone')}};",
	],
	// DayPicker `animate` is never set, `noonSafe`/`timeZone` are never set, only mode="range" is used.
	[
		/\/react-day-picker\/dist\/esm\/useAnimation\.js$/,
		"export function useAnimation(){}",
	],
	[
		/\/react-day-picker\/dist\/esm\/noonDateLib\.js$/,
		"export function createNoonOverrides(){throw new Error('noonSafe is not bundled')}",
	],
	[
		/\/react-day-picker\/dist\/esm\/utils\/convertMatchersToTimeZone\.js$/,
		"export const convertMatchersToTimeZone=m=>m;",
	],
	[
		/\/react-day-picker\/dist\/esm\/selection\/use(Multi|Single)\.js$/,
		"export function useMulti(){};export function useSingle(){}",
	],
	// Month/year dropdowns (captionLayout) are never enabled.
	[
		/\/date-fns\/eachYearOfInterval\.js$/,
		"export const eachYearOfInterval=()=>{throw new Error('date-fns dropdown helper is not bundled')};",
	],
	[
		/\/date-fns\/eachMonthOfInterval\.js$/,
		"export const eachMonthOfInterval=()=>{throw new Error('date-fns dropdown helper is not bundled')};",
	],
	// recharts only reaches es-toolkit/compat get/sortBy/uniqBy/range/isPlainObject/throttle (throttle
	// only for ResponsiveContainer `debounce` > 0, never set). Small stand-ins skip the lodash-compat
	// iteratee/cloneDeep/isMatch graph.
	[
		/\/es-toolkit\/compat\/get\.js$/,
		"export default function get(o,p,d){if(o==null)return d;if(typeof p=='string'||typeof p=='number'){var r=o[p];if(r!==undefined)return r;if(typeof p!='string'||!/[.[\\]]/.test(p))return d;p=p.replace(/\\[['\"]?([^\\]'\"]*)['\"]?\\]/g,'.$1').split('.')}else if(!Array.isArray(p))p=[String(p)];for(var i=0;i<p.length&&o!=null;i++){if(p[i]=='__proto__')return d;o=o[p[i]]}return o===undefined?d:o}",
	],
	[
		/\/es-toolkit\/compat\/sortBy\.js$/,
		"var pr=a=>typeof a=='symbol'?1:a===null?2:a===void 0?3:a!==a?4:0;export default function sortBy(a,it){if(a==null||typeof a!='object')return[];var f=typeof it=='function'?it:o=>o==null?o:o[it];return Array.from(a,(v,i)=>[f(v),i,v]).sort((x,y)=>{var p=x[0],q=y[0];if(p!==q){var m=pr(p),n=pr(q);if(m==n&&m==0)return p<q?-1:1;return m-n}return x[1]-y[1]}).map(e=>e[2])}",
	],
	[
		/\/es-toolkit\/compat\/uniqBy\.js$/,
		"export default function uniqBy(a,f){var s=new Set;return a==null?[]:Array.from(a).filter(v=>{var k=f(v);return!s.has(k)&&s.add(k)})}",
	],
	[
		/\/es-toolkit\/compat\/range\.js$/,
		"export default function range(s,e){var r=[];for(var i=0;i<(e===void 0?s:e-s);i++)r.push((e===void 0?0:s)+i);return r}",
	],
	[
		/\/es-toolkit\/compat\/isPlainObject\.js$/,
		"export default function isPlainObject(o){if(o===null||typeof o!='object')return false;var p=Object.getPrototypeOf(o);return p===null||p===Object.prototype}",
	],
	[
		/\/es-toolkit\/compat\/throttle\.js$/,
		"export default function throttle(f,ms){var t,a;return function(){a=arguments;t||(t=setTimeout(()=>{t=0;f.apply(this,a)},ms))}}",
	],
	// Only Bar/Pie charts render (no Line/Area/Scatter): recharts' Curve imports every d3 curve, none run.
	[
		/\/d3-shape\/src\/curve\/(basis|basisClosed|basisOpen|monotone|natural|step)\.js$/,
		"const f=()=>{throw new Error('d3 curves are not bundled')};export default f;export const point=f,Basis=f,monotoneX=f,monotoneY=f,stepBefore=f,stepAfter=f;",
	],
	[
		/\/d3-shape\/src\/(area|curve\/linearClosed|offset\/(wiggle|silhouette|expand))\.js$/,
		"export default ()=>{throw new Error('d3 area/stack offsets are not bundled')};",
	],
	[
		/\/d3-shape\/src\/curve\/bump\.js$/,
		"const f=()=>{throw new Error('d3 curves are not bundled')};export const bumpX=f,bumpY=f,bumpRadial=f;",
	],
	[
		/\/d3-format\/src\/index\.js$/,
		"const f=()=>{throw new Error('d3-format is not bundled')};export const format=f,formatPrefix=f,formatSpecifier=f,precisionFixed=f,precisionPrefix=f,precisionRound=f;",
	],
];
// zod's ZodString prototype pins every string-format class and regex. These formats are never
// called (shared/src + web/src use email/regex/trim/min/max and z.iso only; guarded by
// src/lib/zod-formats.test.ts), so drop their methods and let rollup shake the classes.
const ZOD_FORMATS =
	/^ {4}(?:url|jwt|emoji|guid|uuid|uuidv[467]|nanoid|cuid2?|ulid|base64(?:url)?|xid|ksuid|ipv[46]|cidrv[46]|e164|datetime|date|time|duration|lowercase|uppercase)\(params\) \{\n {8}return this\.check\([^\n]*\);\n {4}\},\n/gm;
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
		resolveId(source) {
			if (source === "decimal.js-light")
				return fileURLToPath(
					new URL("./src/lib/decimal-lite.ts", import.meta.url),
				);
		},
		load(id) {
			const stub = STUBS.find(([re]) => re.test(id));
			if (stub) used.add(stub[0]);
			return stub?.[1];
		},
		transform(code, id) {
			if (/\/zod\/v4\/classic\/schemas\.js$/.test(id))
				return code.replace(ZOD_FORMATS, "");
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

const CHARTS =
	/\/DashboardCharts\.tsx$|\/decimal-lite\.ts$|\/node_modules\/(recharts|d3-[a-z-]+|victory-vendor|es-toolkit|decimal\.js-light|redux|redux-thunk|react-is|react-redux|@reduxjs\/toolkit|reselect|eventemitter3|immer|internmap)\//;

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
		minify: "terser",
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

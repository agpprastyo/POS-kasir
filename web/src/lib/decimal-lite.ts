// Build-time stand-in for decimal.js-light (recharts' tick math uses only these ops).
// Float math, each result rounded to 15 significant digits, which cancels 0.1+0.2 style drift.
// ponytail: valid while recharts only needs this op set and tick-sized numbers; the build fails
// loudly on a missing method. Upgrade path: drop the alias in vite.config.ts.
const r = (x: number) => (Number.isFinite(x) ? +x.toPrecision(15) : x);
const v = (x: number | Decimal) => (typeof x === "number" ? x : x.n);

export default class Decimal {
	n: number;
	constructor(x: number | Decimal) {
		this.n = v(x);
	}
	abs = () => new Decimal(Math.abs(this.n));
	add = (x: number | Decimal) => new Decimal(r(this.n + v(x)));
	sub = (x: number | Decimal) => new Decimal(r(this.n - v(x)));
	mul = (x: number | Decimal) => new Decimal(r(this.n * v(x)));
	div = (x: number | Decimal) => new Decimal(r(this.n / v(x)));
	mod = (x: number | Decimal) =>
		new Decimal(r(this.n - v(x) * Math.trunc(r(this.n / v(x)))));
	pow = (x: number) => new Decimal(r(this.n ** x));
	log = (base: number) =>
		new Decimal(
			r(base === 10 ? Math.log10(this.n) : Math.log(this.n) / Math.log(base)),
		);
	lt = (x: number | Decimal) => this.n < v(x);
	lte = (x: number | Decimal) => this.n <= v(x);
	isint = () => Number.isInteger(this.n);
	toNumber = () => this.n;
}

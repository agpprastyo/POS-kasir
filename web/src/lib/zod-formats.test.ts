import { describe, expect, it } from "vitest";
import { z } from "zod";

// vite.config.ts strips unused zod string formats from the bundle (#500); the schemas that
// shared/ and web/ really use must keep working. The build-only stubs apply to `vite build`,
// this guards the API surface that the stripped list must not touch.
describe("zod surface used by the app", () => {
	it("keeps email, regex, trim, min/max, iso.date and iso.datetime", () => {
		expect(z.email().safeParse("a@b.co").success).toBe(true);
		expect(z.email().safeParse("nope").success).toBe(false);
		expect(z.string().regex(/^a+$/).safeParse("aa").success).toBe(true);
		expect(z.string().trim().min(1).max(3).parse(" ab ")).toBe("ab");
		expect(z.iso.date().safeParse("2026-02-28").success).toBe(true);
		expect(z.iso.date().safeParse("2026-02-30").success).toBe(false);
		const dt = z.iso.datetime({ offset: true });
		expect(dt.safeParse("2026-02-28T10:00:00+07:00").success).toBe(true);
		expect(dt.safeParse("2026-02-28").success).toBe(false);
		expect(z.coerce.number().parse("5")).toBe(5);
	});
});

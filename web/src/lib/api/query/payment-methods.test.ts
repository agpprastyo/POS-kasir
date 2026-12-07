import { describe, expect, it } from "vitest";
import { paymentKind } from "./payment-methods";

describe("paymentKind (seed names)", () => {
	it("maps api/scripts/seed.sql methods", () => {
		expect(paymentKind("Tunai")).toBe("cash");
		expect(paymentKind("QRIS")).toBe("qris");
		expect(paymentKind("Transfer Bank")).toBe("manual");
		expect(paymentKind("Debit / EDC")).toBe("manual");
		expect(paymentKind(undefined)).toBe("manual");
	});
});

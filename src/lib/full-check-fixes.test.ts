import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { bookingSeated, isOpenNow, realTable, whatsappDigits } from "./bookings";
import { catchFishPrice, processingFor, processingMinimum, weighCatch, type FreshCatchInfo } from "./fresh-catch";
import { customerDeliveryStatus, orderStatusText, orderUpdateText } from "./my-orders";

const dubai = (text: string) => Date.parse(`${text}+04:00`);

describe("minimum processing charge", () => {
  it("a small fish is charged the minimum, a bigger one by weight", () => {
    expect(processingFor(20, 0.25, 10)).toBe(10);
    expect(processingFor(20, 1.5, 10)).toBe(30);
    expect(processingFor(20, 0.25)).toBe(5);
  });
  it("no rate: no charge, whatever the minimum", () => {
    expect(processingFor(null, 1, 10)).toBe(0);
    expect(processingFor(0, 1, 10)).toBe(0);
  });
  it("the minimum goes with the rate used: the fish's own, or the style's", () => {
    expect(processingMinimum(null, 7, 10)).toBe(10);
    expect(processingMinimum(22, 7, 10)).toBe(7);
    expect(processingMinimum(22, null, 10)).toBe(null);
  });
  it("comes on top of cleaning, and holds when weighed", () => {
    expect(catchFishPrice(0.25, "unclean", 5, 20, 10)).toBe(15);
    const fc = { name: "Hammour", style: "Arabic", price: 20, fish: [{ name: "Hammour", kg: 1, cleaning: "cleaned", processing_per_kg: 20, processing_min: 10, style: "Arabic", price: 20 }] } as FreshCatchInfo;
    expect(weighCatch(fc, [{ name: "x", quantity: 1, price: 20 }], 20, [0.3])?.total).toBe(10);
  });
});

describe("open right now (11:00 to 01:00)", () => {
  const open = (t: string) => isOpenNow("11:00", "01:00", dubai(`2026-12-24T${t}:00`));
  it("day, evening and after midnight", () => {
    expect([open("11:00"), open("23:59"), open("00:59")]).toEqual([true, true, true]);
    expect([open("10:59"), open("01:00"), open("05:00")]).toEqual([false, false, false]);
  });
  it("closing before midnight", () => {
    expect(isOpenNow("11:00", "23:00", dubai("2026-12-24T23:30:00"))).toBe(false);
    expect(isOpenNow("11:00", "23:00", dubai("2026-12-24T00:30:00"))).toBe(false);
  });
});

describe("tables", () => {
  const tables = [{ id: "in-3", number: 3 }, { id: "out-3", number: 3 }, { id: "out-20", number: 20 }];
  it("an id, a label or a number of one table is that table", () => {
    expect(realTable("in-3", tables)).toBe("in-3");
    expect(realTable("Inside 3", tables)).toBe("in-3");
    expect(realTable("20", tables)).toBe("out-20");
  });
  it("a number of two tables stays as it came; an unknown one is refused", () => {
    expect(realTable("3", tables)).toBe("3");
    expect(realTable("in-99", tables)).toBe(null);
    expect(realTable("99", tables)).toBe(null);
  });
  const five = [{ date: "2026-12-24", time: "17:00", table: "in-3", phone: "+971501234567" }];
  const seated = (t: string, phone?: string) => bookingSeated(five, "in-3", dubai(`2026-12-24T${t}:00`), phone);
  it("someone else's order at 4:15 is not the 5 PM booking's", () => {
    expect(seated("16:15")).toBe(null);
    expect(seated("16:15", "971509999999")).toBe(null);
  });
  it("the guest's own order is, and anyone's from a little before 5", () => {
    expect(seated("16:15", "971501234567")).toBe(five[0]);
    expect(seated("16:50")).toBe(five[0]);
    expect(seated("17:30")).toBe(five[0]);
  });
});

it("a UAE mobile typed without the 0 gets its country code", () => {
  expect(whatsappDigits("50 123 4567")).toBe("971501234567");
  expect(whatsappDigits("050 123 4567")).toBe("971501234567");
  expect(whatsappDigits("+91 95620 12345")).toBe("919562012345");
});

describe("My Orders once it is over", () => {
  it("delivered and collected", () => {
    const over = { status: "confirmed", complete_notified_at: new Date() };
    expect(orderStatusText(customerDeliveryStatus(over), "done", "delivery")).toBe("Delivered");
    expect(orderStatusText(customerDeliveryStatus(over), "done", "takeaway")).toBe("Collected");
    expect(customerDeliveryStatus({ status: "confirmed" })).toBe("confirmed");
    expect(customerDeliveryStatus({ status: "cancelled", complete_notified_at: new Date() })).toBe("cancelled");
  });
  it("a finished visit is not called confirmed", () => {
    expect(orderUpdateText("booking", orderStatusText("completed", "done", "booking"))).toBe("Your table booking: visit complete");
  });
});

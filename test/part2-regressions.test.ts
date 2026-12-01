// Part 2 regression checks. Each numbered problem in docs/ai-code-review.md (the review of the
// AI-written sketch) has a test here that runs against the real module. The sketch itself is not
// in this repository, so these checks show the corrected behaviour rather than re-running the sketch.
import { describe, test, expect } from "vitest";
import {
  Billing,
  Matter,
  TimeEntry,
  ValidationError,
  StateError,
  type Role,
} from "../docs/ts/billing.js";

const bad = <T>(value: unknown): T => value as T;

let seq = 0;
const matter = (fields: { billing?: "hourly" | "flat"; flatFeeCents?: number | null; rateOverridesCents?: Partial<Record<Role, number>> } = {}) =>
  new Matter({ id: `M${++seq}`, name: "Client", ...fields });

const entry = (m: Matter, fields: { role?: Role; minutes?: number; description?: string } = {}) =>
  new TimeEntry({
    id: `E${++seq}`,
    matter: m,
    person: "Ada Lovelace",
    role: fields.role ?? "Partner",
    date: "2026-03-01",
    minutes: fields.minutes ?? 60,
    description: fields.description ?? "Drafted motion",
  });

const ISSUE = "2026-03-01";

describe("Part 2 #1: invoices do not share an entries list", () => {
  test("each invoice keeps only its own entries", () => {
    const m = matter();
    const billing = new Billing();
    const first = entry(m);
    const second = entry(m);
    const a = billing.invoice({ matter: m, entries: [first], issueDate: ISSUE });
    const b = billing.invoice({ matter: m, entries: [second], issueDate: ISSUE });
    expect(a.entries.map((e) => e.id)).toEqual([first.id]);
    expect(b.entries.map((e) => e.id)).toEqual([second.id]);
  });
});

describe("Part 2 #2: rounding up to tenths, with a 0.1 h minimum", () => {
  test("7 minutes is 0.2 h ($80 at the partner rate) and 1 minute is 0.1 h ($40)", () => {
    const m = matter();
    const seven = new Billing().invoice({ matter: m, entries: [entry(m, { minutes: 7 })], issueDate: ISSUE });
    const one = new Billing().invoice({ matter: m, entries: [entry(m, { minutes: 1 })], issueDate: ISSUE });
    expect(seven.lines[0].amountCents).toBe(8000);
    expect(one.lines[0].amountCents).toBe(4000);
  });
});

describe("Part 2 #3: invoice lifecycle", () => {
  test("an invoice has a number and a status, can be voided, and locks its entries", () => {
    const m = matter();
    const billing = new Billing();
    const e = entry(m);
    const inv = billing.invoice({ matter: m, entries: [e], issueDate: ISSUE });
    expect(inv.number).toMatch(/^INV-2026-\d{4}$/);
    expect(inv.status).toBe("finalized");
    expect(() => e.update({ minutes: 30 })).toThrow(StateError);
    billing.void(inv);
    expect(inv.status).toBe("voided");
    expect(() => e.update({ minutes: 30 })).not.toThrow();
  });
});

describe("Part 2 #4: matter-level rules", () => {
  test("a matter rate override replaces the default rate for that role", () => {
    const m = matter({ rateOverridesCents: { Partner: 30000 } });
    const inv = new Billing().invoice({ matter: m, entries: [entry(m, { minutes: 30 })], issueDate: ISSUE });
    expect(inv.lines[0].amountCents).toBe(15000);
  });

  test("a flat-fee matter bills the fee, whatever the hours logged", () => {
    const m = matter({ billing: "flat", flatFeeCents: 50000 });
    const inv = new Billing().invoice({ matter: m, entries: [entry(m, { minutes: 600 })], issueDate: ISSUE });
    expect(inv.totalCents).toBe(50000);
  });
});

describe("Part 2 #5: unknown roles fail loudly, never NaN", () => {
  test("an unknown role is rejected when the entry is created", () => {
    const m = matter();
    expect(() => entry(m, { role: bad<Role>("intern") })).toThrow(ValidationError);
  });
});

describe("Part 2 #6: input validation", () => {
  test("zero minutes and an empty description are rejected", () => {
    const m = matter();
    expect(() => entry(m, { minutes: 0 })).toThrow(ValidationError);
    expect(() => entry(m, { description: "" })).toThrow(ValidationError);
  });
});

describe("Part 2 #7: money in integer cents, half up", () => {
  test("a half-cent line rounds up, not to the nearest even cent", () => {
    const m = matter({ rateOverridesCents: { Paralegal: 10050 } });
    const inv = new Billing().invoice({
      matter: m,
      entries: [entry(m, { role: "Paralegal", minutes: 6 })],
      issueDate: ISSUE,
      discountPercent: 50,
    });
    expect(inv.subtotalCents).toBe(1005);
    expect(inv.discountCents).toBe(503);
    expect(inv.totalCents).toBe(502);
  });
});

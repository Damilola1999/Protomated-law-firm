import {
  describe,
  test,
  expect,
} from "vitest";
import {
  Billing,
  Matter,
  TimeEntry,
  ValidationError,
  StateError,
  divRoundHalfUp,
  type Role,
} from "../docs/ts/billing.js";

// Tests pass deliberately wrong values to check validation; this helper makes that explicit.
const bad = <T>(value: unknown): T =>
  value as T;

let seq = 0;
const hourly = () =>
  new Matter({
    id: `M${++seq}`,
    name: "Smith v. Jones",
  });
const entry = (
  matter: Matter,
  fields: Partial<{
    role: Role;
    minutes: number;
    description: string;
    date: string;
  }> = {},
) =>
  new TimeEntry({
    id: `E${++seq}`,
    matter,
    person: "Ada Lovelace",
    role: "Partner",
    date: "2026-03-01",
    minutes: 60,
    description: "Drafted motion",
    ...fields,
  });

describe("rounding", () => {
  test("minutes round up to 6-minute tenths", () => {
    const m = hourly();
    for (const [minutes, tenths] of [
      [1, 1],
      [6, 1],
      [7, 2],
      [60, 10],
      [61, 11],
    ] as const) {
      expect(
        entry(m, { minutes })
          .billableTenths,
        `${minutes} min`,
      ).toBe(tenths);
    }
  });

  test("amounts are tenths times rate, in cents", () => {
    const m = hourly();
    const total = (
      role: Role,
      minutes: number,
    ) =>
      new Billing().invoice({
        matter: m,
        entries: [
          entry(m, { role, minutes }),
        ],
        issueDate: "2026-03-01",
      }).totalCents;
    expect(total("Partner", 90)).toBe(
      60000,
    );
    expect(total("Associate", 7)).toBe(
      5000,
    );
    expect(total("Paralegal", 1)).toBe(
      1200,
    );
  });

  test("a matter rate override replaces the default for that role only", () => {
    const m = new Matter({
      id: "M9",
      name: "Discount client",
      rateOverridesCents: {
        Associate: 30000,
      },
    });
    const inv = new Billing().invoice({
      matter: m,
      entries: [
        entry(m, {
          role: "Associate",
          minutes: 30,
        }),
        entry(m, {
          role: "Partner",
          minutes: 6,
        }),
      ],
      issueDate: "2026-03-01",
    });
    expect(
      inv.lines.map(
        (l) => l.amountCents,
      ),
    ).toEqual([15000, 4000]);
  });

  test("line amounts round half up to the cent", () => {
    const m = new Matter({
      id: "M10",
      name: "Odd rate",
      rateOverridesCents: {
        Paralegal: 3335,
      },
    });
    const inv = new Billing().invoice({
      matter: m,
      entries: [
        entry(m, {
          role: "Paralegal",
          minutes: 6,
        }),
      ],
      issueDate: "2026-03-01",
    });
    expect(
      inv.lines[0].amountCents,
    ).toBe(334); // 333.5 -> 334
  });

  test("discount rounds half up and total is subtotal minus discount", () => {
    const m = new Matter({
      id: "M11",
      name: "Half cent",
      rateOverridesCents: {
        Paralegal: 10050,
      },
    });
    const inv = new Billing().invoice({
      matter: m,
      entries: [
        entry(m, {
          role: "Paralegal",
          minutes: 6,
        }),
      ],
      issueDate: "2026-03-01",
      discountPercent: 50,
    });
    expect(inv.subtotalCents).toBe(
      1005,
    );
    expect(inv.discountCents).toBe(503); // 502.5 -> 503
    expect(inv.totalCents).toBe(502);
  });

  test("divRoundHalfUp rounds .5 up", () => {
    expect(divRoundHalfUp(4, 10)).toBe(
      0,
    );
    expect(divRoundHalfUp(5, 10)).toBe(
      1,
    );
    expect(divRoundHalfUp(15, 10)).toBe(
      2,
    );
  });
});

describe("validation", () => {
  test("minutes must be a whole number above zero", () => {
    const m = hourly();
    for (const minutes of [
      0,
      -5,
      1.5,
      bad<number>("30"),
      NaN,
      bad<number>(undefined),
    ]) {
      expect(
        () => entry(m, { minutes }),
        `minutes=${String(minutes)}`,
      ).toThrow(ValidationError);
    }
  });

  test("description is required, trimmed, and at most 200 characters", () => {
    const m = hourly();
    for (const description of [
      "",
      "   ",
      "x".repeat(201),
    ]) {
      expect(() =>
        entry(m, { description }),
      ).toThrow(ValidationError);
    }
    expect(
      entry(m, {
        description: "  ok  ",
      }).description,
    ).toBe("ok");
    expect(
      entry(m, {
        description: "x".repeat(200),
      }).description.length,
    ).toBe(200);
  });

  test("unknown roles and impossible dates are rejected", () => {
    const m = hourly();
    expect(() =>
      entry(m, {
        role: bad<Role>("Intern"),
      }),
    ).toThrow(ValidationError);
    expect(() =>
      entry(m, { date: "2026-02-30" }),
    ).toThrow(ValidationError);
    expect(() =>
      entry(m, { date: "03/01/2026" }),
    ).toThrow(ValidationError);
  });

  test("discount must be a whole percent from 0 to 100", () => {
    const m = hourly();
    const e = entry(m);
    for (const discountPercent of [
      -1, 101, 2.5,
    ]) {
      expect(() =>
        new Billing().invoice({
          matter: m,
          entries: [e],
          issueDate: "2026-03-01",
          discountPercent,
        }),
      ).toThrow(ValidationError);
    }
  });

  test("matter setup is checked", () => {
    expect(
      () =>
        new Matter({
          id: "X",
          name: "X",
          billing: bad("retainer"),
        }),
    ).toThrow(ValidationError);
    expect(
      () =>
        new Matter({
          id: "X",
          name: "X",
          billing: "hourly",
          flatFeeCents: 100,
        }),
    ).toThrow(ValidationError);
    expect(
      () =>
        new Matter({
          id: "X",
          name: "X",
          billing: "flat",
          flatFeeCents: null,
        }),
    ).toThrow(ValidationError);
    expect(
      () =>
        new Matter({
          id: "X",
          name: "X",
          rateOverridesCents: bad({
            Intern: 100,
          }),
        }),
    ).toThrow(ValidationError);
  });

  test("an hourly invoice needs at least one entry", () => {
    expect(() =>
      new Billing().invoice({
        matter: hourly(),
        entries: [],
        issueDate: "2026-03-01",
      }),
    ).toThrow(ValidationError);
  });
});

describe("flat-fee matters", () => {
  test("bill the flat fee, not the hours", () => {
    const m = new Matter({
      id: "F1",
      name: "Will",
      billing: "flat",
      flatFeeCents: 50000,
    });
    const inv = new Billing().invoice({
      matter: m,
      entries: [
        entry(m, { minutes: 600 }),
        entry(m, { minutes: 60 }),
      ],
      issueDate: "2026-03-01",
    });
    expect(inv.totalCents).toBe(50000);
    expect(inv.lines).toHaveLength(1);
  });

  test("discount applies to the flat fee", () => {
    const m = new Matter({
      id: "F2",
      name: "Will",
      billing: "flat",
      flatFeeCents: 50000,
    });
    const inv = new Billing().invoice({
      matter: m,
      entries: [],
      issueDate: "2026-03-01",
      discountPercent: 10,
    });
    expect(inv.totalCents).toBe(45000);
  });

  test("only one active invoice per flat-fee matter", () => {
    const m = new Matter({
      id: "F3",
      name: "Will",
      billing: "flat",
      flatFeeCents: 50000,
    });
    const b = new Billing();
    const first = b.invoice({
      matter: m,
      entries: [],
      issueDate: "2026-03-01",
    });
    expect(() =>
      b.invoice({
        matter: m,
        entries: [],
        issueDate: "2026-03-02",
      }),
    ).toThrow(StateError);
    b.void(first);
    expect(
      b.invoice({
        matter: m,
        entries: [],
        issueDate: "2026-03-03",
      }).number,
    ).toBe("INV-2026-0002");
  });
});

describe("invoice lifecycle", () => {
  test("entries on a finalized invoice cannot change", () => {
    const m = hourly();
    const e = entry(m);
    new Billing().invoice({
      matter: m,
      entries: [e],
      issueDate: "2026-03-01",
    });
    expect(() =>
      e.update({ minutes: 30 }),
    ).toThrow(StateError);
    expect(() =>
      e.update({
        description: "changed",
      }),
    ).toThrow(StateError);
  });

  test("an entry cannot be on two active invoices", () => {
    const m = hourly();
    const e = entry(m);
    const b = new Billing();
    b.invoice({
      matter: m,
      entries: [e],
      issueDate: "2026-03-01",
    });
    expect(() =>
      b.invoice({
        matter: m,
        entries: [e],
        issueDate: "2026-03-02",
      }),
    ).toThrow(StateError);
  });

  test("entries from another matter are rejected", () => {
    const m1 = hourly();
    const m2 = hourly();
    expect(() =>
      new Billing().invoice({
        matter: m1,
        entries: [entry(m2)],
        issueDate: "2026-03-01",
      }),
    ).toThrow(ValidationError);
  });

  test("voiding frees the entries and removes the invoice from billed totals", () => {
    const m = hourly();
    const e = entry(m, { minutes: 6 });
    const b = new Billing();
    const inv = b.invoice({
      matter: m,
      entries: [e],
      issueDate: "2026-03-01",
    });
    expect(b.billedCents(m)).toBe(4000);
    b.void(inv);
    expect(inv.status).toBe("voided");
    expect(b.billedCents(m)).toBe(0);
    e.update({ minutes: 12 });
    expect(e.billableTenths).toBe(2);
    b.invoice({
      matter: m,
      entries: [e],
      issueDate: "2026-03-05",
    });
    expect(b.billedCents(m)).toBe(8000);
  });

  test("a voided invoice cannot be voided again", () => {
    const m = hourly();
    const b = new Billing();
    const inv = b.invoice({
      matter: m,
      entries: [entry(m)],
      issueDate: "2026-03-01",
    });
    b.void(inv);
    expect(() => b.void(inv)).toThrow(
      StateError,
    );
  });
});

describe("invoice numbers", () => {
  test("count up within each year", () => {
    const m = hourly();
    const b = new Billing();
    const num = (issueDate: string) =>
      b.invoice({
        matter: m,
        entries: [entry(m)],
        issueDate,
      }).number;
    expect(num("2026-03-01")).toBe(
      "INV-2026-0001",
    );
    expect(num("2026-03-02")).toBe(
      "INV-2026-0002",
    );
  });

  test("the year is the issue date year, so New Year starts a new count", () => {
    const m = hourly();
    const b = new Billing();
    const num = (issueDate: string) =>
      b.invoice({
        matter: m,
        entries: [entry(m)],
        issueDate,
      }).number;
    expect(num("2026-12-31")).toBe(
      "INV-2026-0001",
    );
    expect(num("2027-01-02")).toBe(
      "INV-2027-0001",
    );
  });

  test("voided numbers are never reused", () => {
    const m = hourly();
    const b = new Billing();
    b.invoice({
      matter: m,
      entries: [entry(m)],
      issueDate: "2026-03-01",
    });
    const second = b.invoice({
      matter: m,
      entries: [entry(m)],
      issueDate: "2026-03-02",
    });
    b.void(second);
    expect(
      b.invoice({
        matter: m,
        entries: [entry(m)],
        issueDate: "2026-03-03",
      }).number,
    ).toBe("INV-2026-0003");
  });

  test("a failed invoice does not use up a number", () => {
    const m = hourly();
    const b = new Billing();
    expect(() =>
      b.invoice({
        matter: m,
        entries: [],
        issueDate: "2026-03-01",
      }),
    ).toThrow();
    expect(
      b.invoice({
        matter: m,
        entries: [entry(m)],
        issueDate: "2026-03-01",
      }).number,
    ).toBe("INV-2026-0001");
  });
});

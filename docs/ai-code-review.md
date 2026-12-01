# Review: AI-written time and invoice classes

Scope: the TypeScript-style sketch that an AI assistant wrote for the time-entry and invoice spec (Harbor & Finch Law, spec v0.2). The examples were run with Node 24 on a plain-JavaScript translation of the sketch (types removed, behaviour unchanged). The app's own billing module in `docs/ts/billing.ts` is the reference for correct behaviour.

## Problems, most damaging first

### 1. All invoices share one entries list

`Invoice.entries` is a `static` property, so every invoice shares the same array.

```ts
const a = new Invoice();
a.add(new TimeEntry("A", "partner", 60, "x"));
const b = new Invoice();          // a new, empty invoice
console.log(b.total(), Invoice.entries.length); // 400 1
```

- **Why it matters:** one client's invoice can include another client's work. This is wrong billing, and it is the most serious bug here.
- **Fix:** make `entries` an instance field, `private readonly entries: TimeEntry[] = []`, set in the constructor.

### 2. Rounding under-bills and can bill nothing

`billableHours()` uses `Number((minutes / 60).toFixed(1))`, which rounds to the nearest tenth. The spec says round **up** in 6-minute steps, with a minimum of 0.1 h.

```ts
new TimeEntry("m", "associate", 7, "x").amount();   // 25   (spec: 0.2 h = 50)
new TimeEntry("m", "partner", 1, "x").billableHours(); // 0  (spec: 0.1)
```

- **Why it matters:** direct revenue loss on every short entry. A 1-minute entry is billed $0.
- **Fix:** `const tenths = Math.ceil(minutes / 6)` in integers, then convert to cents.

### 3. No invoice lifecycle

There is no invoice number, no status, no `void()`, and no lock on billed entries (spec rules 7–9).

```ts
"number" in new Invoice()  // false
"void" in new Invoice()    // false
```

- **Why it matters:** the same entry can be billed on several invoices, and billed entries can still be edited. Both break the spec and can lead to double billing.
- **Fix:** model the invoice as a small state machine (finalized, voided) and lock entries while they are on an active invoice.

### 4. No matter-level rules

- Rates are a single global object. Matter rate overrides (rule 4) do not exist.
- Flat-fee matters (rule 5) do not exist. From the code, a flat-fee matter would bill its hours. (Read from code, not run.)
- **Fix:** store billing type, flat fee, and rate overrides on the matter, and read rates from it.

### 5. Unknown roles give `NaN`, silently

The rates object has no entry for `"intern"`, so the lookup returns `undefined` and the amount becomes `NaN`. Nothing throws.

```ts
new TimeEntry("m", "intern", 60, "x").amount();    // NaN
// NaN flows into every invoice total that includes this entry
```

- **Why it matters:** a single bad role makes the whole invoice total `NaN`, and nothing stops it being sent. This is worse than a crash because it fails quietly.
- **Fix:** type `role` as a union (`"Partner" | "Associate" | "Paralegal"`), and check it at runtime in the constructor. Throw a validation error that names the allowed roles.

### 6. No input validation

```ts
new TimeEntry("m", "partner", 0, "x").amount();    // 0   (zero minutes accepted)
new TimeEntry("m", "partner", 60, "").description; // ""  (empty description accepted)
```

- The 200-character limit is not enforced.
- Minutes are not checked to be whole numbers above zero.
- **Fix:** validate in the constructor and throw clear errors.

### 7. Float arithmetic for money

Amounts are floats, so `toFixed` can round the wrong way at the half-cent.

```ts
(1.005).toFixed(2); // "1.00"  (spec: 1.01)
```

- **Why it matters:** amounts can be a cent off from what the firm expects.
- **Fix:** integer cents everywhere, with a half-up integer division (the app's `divRoundHalfUp` does this).

## What went wrong when the AI wrote it

- It produced a sketch of classes, not the module the spec asked for. It shows no check against the spec's numbered rules and includes no tests.
- The shared-list bug is the classic mistake of a static or mutable class-level field. Typing does not catch it.
- The rounding bug came from reading "billed in tenths" as "round to one decimal place", not "round up in 6-minute steps".
- The role was typed as a plain string, so the compiler could not flag `"intern"`.

## What to ask for next time

- One test per numbered spec rule, with worked numbers. For example: "7 minutes, partner = 0.2 h = $80".
- A `Role` union type, and instance state set in the constructor, with no static or shared fields.
- Integer cents for all money, with no floats.
- An explicit list of what was not implemented.
- A list of every assumption made about rounding and dates.

## Status in the current module

The sketch is not in this repository, so its examples cannot be re-run here. Each problem is instead pinned by a regression test in `test/part2-regressions.test.ts`, which runs against the real module. `npm test` runs them with the rest of the suite.

| # | Problem in the sketch | Status now | Checked by |
|---|----------------------|-----------|-----------|
| 1 | Shared static entries list | Fixed. Each invoice holds only its own entries. | Part 2 #1 |
| 2 | Rounding to nearest tenth, 1 minute bills $0 | Fixed. Rounds up in 6-minute steps. 7 min = $80, 1 min = $40 at partner rate. | Part 2 #2, and the rounding group in `billing.test.ts` |
| 3 | No invoice number, status, void or entry lock | Fixed. | Part 2 #3, and the lifecycle and numbering groups |
| 4 | No matter rate overrides or flat-fee matters | Fixed. | Part 2 #4, and the flat-fee group |
| 5 | Unknown role gives `NaN` silently | Fixed. Throws `ValidationError`. | Part 2 #5 |
| 6 | No input validation | Fixed. Zero minutes and empty descriptions are rejected. | Part 2 #6, and the validation group |
| 7 | Float money, `toFixed` rounding | Fixed. Integer cents, half up. | Part 2 #7 |

**Still open in the current module:** the flat-fee rule and invoice numbering are per `Billing` instance, not per ledger. See the README, "Known problem". No test covers this yet, because the fix is a design change.

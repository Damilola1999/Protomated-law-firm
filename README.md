# Billing module: time entries and invoices

Records time against legal matters and turns it into invoices. TypeScript, no runtime dependencies. Money is whole cents, and every rounding step goes through one function.

## How to run

Requires Node.js 24 (the version the tests were run on).

```bash
npm install
npm test            # 32 tests: 24 for the module, 8 Part 2 regression checks
npm run typecheck   # strict TypeScript, no output files
```

The browser app (`docs/app.html`) needs a local HTTP server, because it loads the `.ts` files and compiles them in the browser with Sucrase from a CDN:

```bash
cd docs && python -m http.server 8000   # then open http://localhost:8000/app.html
```

## Design

| Class | Responsibility | Why it is separate |
|------|----------------|--------------------|
| `Matter` | Billing type (hourly or flat), flat fee, and rate overrides by role. | Rates and billing rules belong to the client matter, so adding a rule means changing one class. |
| `TimeEntry` | Its own validation, its 6-minute tenth calculation, and its lock. `update()` refuses once it is billed. | An entry can check itself, and it cannot be changed while it is on an invoice. |
| `Billing` | Creates and voids invoices, applies the flat-fee rule, assigns numbers, and totals billed amounts. | Invoice rules and numbering span several entries, so they live in one place. |
| `ValidationError` / `StateError` | Bad input versus a conflict with the current state. | The UI can show different messages for "fix your input" and "this is already billed". |
| `divRoundHalfUp` | The only rounding function. | One place to get half-up rounding right. |

Money is integer cents throughout. Validation runs before any state change, so a failed call leaves nothing behind.

## Spec gaps and the decisions I made

The spec was not in the repository, so these are the points where I had to choose. The decision and its reason are recorded in [docs/index.html](docs/index.html), section 5.

| Gap | Decision |
|------|----------|
| Time rounding: per entry, per day, or per matter? | Per entry, up to the next tenth. Two 1-minute entries bill 0.2 h. **Needs firm confirmation.** |
| What does a discount apply to on a flat-fee matter? | The flat fee. One rule covers both billing types. |
| Can a flat-fee matter be invoiced with no time logged? | Yes. Only one active invoice per flat matter. |
| When is the rate read? | At invoice creation, so a rate change affects unbilled entries. |
| Drafts? | None. An invoice is final when created. |
| Which year does an invoice number use? | The issue date's year, which makes New Year behaviour explicit. |
| Voiding: are numbers reused? | Never. The counter only moves forward. |
| Fractional discounts? | No. Whole percents, 0 to 100. |

## Known problem

The flat-fee rule and the invoice counter are kept per `Billing` instance, not per ledger. Two instances can issue two active invoices on one flat matter, and both can number their first invoice `INV-2026-0001`. The entry lock is safe, because it lives on the entry. The browser app uses a single instance, so it is not affected. Reproduce it with:

```ts
const flat = new Matter({ id: "F1", name: "Flat", billing: "flat", flatFeeCents: 50000 });
new Billing().invoice({ matter: flat, entries: [], issueDate: "2026-03-01" }); // INV-2026-0001
new Billing().invoice({ matter: flat, entries: [], issueDate: "2026-03-01" }); // INV-2026-0001 again, no error
```

## Next step with more time

Move the ledger state (invoices, numbers, and the flat-fee check) into a single store that every invoice goes through, and add failing tests for the two cases above first. After that, persistence: invoices currently live in memory only.

## Other documents

- [docs/ai-code-review.md](docs/ai-code-review.md): Part 2 review of the AI-written sketch, with each problem mapped to its regression test.
- [docs/index.html](docs/index.html): full reference, rules, test coverage, design decisions, known limits, and the AI use log (section 8).
- [docs/submission-notes.md](docs/submission-notes.md): video outline and submission checklist.

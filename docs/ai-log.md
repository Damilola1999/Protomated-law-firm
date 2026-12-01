# AI log: billing module

## 1. Prompts

_Reconstructed, not the original prompts. Replace before submitting._

1. Write a TypeScript sketch of time entries, invoices and rates by role.
2. Check the sketch against the spec's numbered rules, with failing examples.
3. Keep each invoice's entries separate, and use integer cents with half-up rounding.
4. Round time up in 6-minute steps; reject unknown roles with an error, not `NaN`.
5. Add matter rate overrides, flat fees, invoice numbers, void and entry locks.
6. Add validation and one test per numbered rule.

## 2. Where AI was used

The first class sketch, reviewed in [ai-code-review.md](ai-code-review.md). Other files (AI involvement not recorded): `docs/ts/billing.ts`, `docs/ts/app.ts`, `docs/app.html`, `test/billing.test.ts`, `docs/index.html`.

## 3. Key step: raw output

It isn't in the repository. The review in [ai-code-review.md](ai-code-review.md) records its problems.

## 4. Kept, changed, dropped, added

| Action  | Change                                                                                                   | Reason                                  |
| ------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Kept    | Class design: entries, invoices, rate table                                                              | Sound shape; details were wrong         |
| Changed | Shared static list, `toFixed` rounding, float money, string roles, global rates, editable billed entries | Each caused a wrong or unsafe result    |
| Dropped | `toFixed` money arithmetic; silent `NaN`                                                                 | Integer cents; errors now thrown        |
| Added   | Invoice numbers, void, entry locks, flat fees, matter rates, validation, 32 tests                        | Spec rules and checks the sketch lacked |

## 5. Where the AI got it wrong

| #   | Error                                                     | Status                |
| --- | --------------------------------------------------------- | --------------------- |
| 1   | Shared static entries list: cross-client billing          | Fixed (Part 2 #1)     |
| 2   | `toFixed(1)` rounding: 1 minute billed $0                 | Fixed (Part 2 #2)     |
| 3   | No invoice numbers, void or entry lock                    | Fixed                 |
| 4   | Unknown role gave `NaN` silently                          | Fixed (Part 2 #5)     |
| 5   | Docs named `src/billing.ts`, which doesn't exist          | Fixed                 |
| 6   | Assumed per-entry rounding (two 1-minute entries = 0.2 h) | Open: firm to confirm |

Not AI-attributed: the per-instance numbering bug, unfixed. See the [README](../README.md).

## 6. Good at, and not good at

- **Good at:** a plausible class structure and the basic domain.
- **Not good at:** exact spec rules, shared-state invariants, and failing loudly. The `NaN` path passed silently.

## 7. How this was checked

- `npm test`: 32 of 32 pass. `npm run typecheck` passes.
- Breaking the rounding rule, or the matter check, fails the tests (checked on a scratch copy).
- Not checked: the original sketch (not in the repo), and the browser app by the author.

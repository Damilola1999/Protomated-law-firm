# Submission notes

Written for: you, before you send the assessment. Nothing in this file has been sent.

## Submission checklist

| Item | Where | Status |
|------|-------|--------|
| 1. Repository, with a way to open it and how to run tests | This repo | **Not done.** No commits yet, so nothing can be shared. Pick a host and say when to commit. |
| 2. README: design, spec gaps and decisions, next step | `README.md` | Done. Check it still reads as a page or less. |
| 3. Part 2 document: problems and runnable examples | `docs/ai-code-review.md`, `test/part2-regressions.test.ts` | Done. The sketch itself is not in the repo, so the examples are regression tests against the real module. |
| 4a. AI log: prompts and where AI was used | `docs/index.html`, section 8.1 | **Prompts missing.** Paste them in. |
| 4b. AI log: raw output for a key step | `docs/index.html`, section 8.2 | **Missing.** Paste it or link the chat. |
| 4c. Kept / changed / dropped / added table | `docs/index.html`, section 8.3 | Done. |
| 4d. Two or more things the AI got wrong | `docs/index.html`, section 8.4 | Done. |
| 5. Video, 3 to 5 minutes | Outline below | **Not recorded.** I cannot record video. |
| 6. Short notes | Below | Drafts only. Rewrite them in your own words. |

**Spec text:** the Harbor & Finch spec (v0.2) is not in the repository. The spec-gap table in the README is reconstructed from the decisions the code and docs record. Paste the spec here and I can check it for gaps and contradictions the table may have missed.

## Video outline (3 to 5 minutes)

1. **Tests passing (about 40 seconds).** Run `npm test` and show 32 of 32 passing. Then run `npm run typecheck`.
2. **Design decision (about 1 minute).** Why `Billing` owns invoice rules and numbering, while `TimeEntry` checks itself and locks itself. Open `docs/ts/billing.ts` and point to `invoice()`.
3. **Spec decision (about 1 minute).** Per-entry rounding, so two 1-minute entries bill 0.2 hours. Say it is a choice you made and that the firm needs to confirm it.
4. **Where the AI was wrong (about 1.5 minutes).** Open `docs/ai-code-review.md`, problem 1: the static shared entries list. Explain how you caught it: you read the sketch and tested its behaviour. Then show `test/part2-regressions.test.ts`, Part 2 #1.
5. **Known problem (about 1 minute).** Run the two-line reproduction from the README and show two invoices both numbered `INV-2026-0001`. Say what the next fix would be.

## Notes (drafts: rewrite in your own words)

**One thing that was harder than expected**

> [Replace with your own experience.] Fact from the repo: "billed in tenths" can mean round to one decimal place, or round up in 6-minute steps. The AI sketch read it the first way, so a 1-minute entry billed $0 (`docs/ai-code-review.md`, problem 2).

**One thing I'm not sure about**

> [Replace with your own view.] Facts from the repo: whether per-entry rounding is what the firm wants (two 1-minute entries bill 0.2 hours), and whether a flat-fee invoice should lock the hours logged against it when those hours add nothing to the total. The code does lock them.

## Email (draft, not sent)

To: [hiring manager email]
Subject: Engineer Assessment - [Your Name]

Hello,

Please find my assessment below. Each link is set so that you can open it.

- Repository: [link]
- Documents (README, Part 2 review, AI log): [link]
- Video walkthrough: [link]

[Your Name]

---

Before you send: check the repository link opens for someone who is not logged in, the video is set to unlisted or shared, and the AI log contains the real prompts. Questions about the assessment go to dele@protomated.com, subject "Assessment Question - [Your Name]".

# 69. A `no` needs a look at our saved articles of all feeds; the draw day counts from the draw time; "already true at the draw" needs a quote

Status: proposed, awaiting the owner. The code and tests are on branch `claude/resolver-no-check-66bbc1`; nothing is deployed, merged or pushed, and no model was called. Follows 0034, 0038, 0055, 0061. Amends 0038 (Amendment 2026-10-22 (2): the evidence, "nothing dated before the draw counts", `criterion_met_at_issue`), the operator decision of 2026-10-22 in the header of `gather.js`, and 0055 (which days the coverage guard reads).
Date: 2026-12-15

## Context: what was seen
- On 2026-12-15 all 21 `no` verdicts in the record were checked against the open web. Of the 12 in scope for the score, 6 hold, 3 are wrong, 2 were already true when drawn and 1 cannot be told.
- The causes are in `newsPredictionResolver`:
  1. **A `no` with no look.** A question whose story had no entry after the draw got `no` by rule past due + 3 days (`rule:no_entries_after_draw`), with no model call and no other check: 12 of the 21.
  2. **The evidence was the story's own entries only.** Macy's parade (`c1dbb48e2082b5e53e7e`): two saved articles of 2026-11-28 (Euronews, BBC) say the parade took place; no entry was added to the story, so the bundle was empty.
  3. **The draw day was cut out.** Supreme Court (`8c32cdf6169b12c9e9b1`): drawn 2026-11-02 at 20:25 UTC; a saved article published at 23:18 UTC the same day reports the denial.
  4. **"Already true when drawn" could not be seen.** Whatley (`0bd29a975d9a1d7c9353`) and the Nobel document (`c3c468b380087d675fcd`): the rule path never calls the judge, and nothing from before the draw was read.
  5. **A judge mistake on a date.** Spain (`1663c3b79af0be700855`, `deepseek-v4-pro`, 2026-10-28): the judge saw "Calls Snap Election for November 29" and answered that 29 November 2026 "is not late 2026".
- Read in the record for this change (`record/facts/`, 2026-09-20 to 2026-12-14): 51,705 `article` facts; live ones exist from 2026-10-22, 500 to 800 a day. All 2,264 `entry` facts have `payload.summary` null, so the judge reads entry titles only. An entry's stored time is the publish time of its earliest source; its title is written by our model at a later run.

## Decision
1. **Two parts of evidence, both from our own record** (`gather.js` `buildBundle`):
   - the story's own entries (and operator-assigned articles), as before;
   - the `article` facts of **every feed** that share words with the question, whether or not a story holds them.
   No web search, no page fetch, no new service, no entry of another story.
2. **The pick uses no model** (`pick.js`). The words of the question and of its story title are weighted by how rare each is in the saved articles. An article is a candidate when it shares at least 2 of those words and at least 25% of their total weight. The strongest 12 written at or after the draw and the strongest 4 written before it are kept. The window is the day before the draw to due + 3 days.
3. **Before or after the draw is decided by the publish time, to the second.** An item published at or after the draw time counts as after, on the draw day too. An article without a publish time (`precision: day`) counts from the start of its day, so on the draw day it is "before". A question that knows only its draw day is treated as drawn at the end of that day.
4. **An article from before the draw is shown marked "before issue".** Code refuses a `yes` that cites one (`lib.js` `validateDraft`). It can only show that the event was already true.
5. **`void criterion_met_at_issue` from evidence is allowed again, with the quote rule of a `yes`:** a verbatim quote of at least 12 characters found by code in the cited item, and a second pass that agrees. Without a quote the answer is not accepted. The quote stays on the draft row; the verdict row of a void carries no evidence, as before.
6. **The rule `no` is kept only for an empty bundle:** no entry of the story since the draw and no article of any feed that matches. Its label is `rule:no_entry_no_article`, so the record tells these apart from the old unchecked ones. Any bundle with an item goes to the judge.
7. **Coverage guard (0055):** the draw day now needs a healthy Run too, and a day counts as covered only when its articles were saved (`inputs.rawDay` `present`), since the articles are now part of the evidence. Checked on the 6,225 open questions of 2026-12-14: neither rule adds a gap for any of them.
8. **Judge prompt** (`draft.js`): it gives the issue time, marks each item ("feed article", "before issue"), tells the judge to use a feed article only when it is about the same event, actor and place, and states how dates are read: "Early" in a year means January to April, "mid" May to August, "late" September to December; a period or a deadline includes its first and its last day. The Spain question is a regression case (`test/fixtures/judgeCases.json`).
9. **Unchanged:** WATCH (a feed article never makes a candidate), the nightly cap, the grace of 3 days, two agreeing passes for a `yes`, the record-gap void, no probability in the prompt, no alarm or email.
10. **No existing verdict is rewritten.** Verdict rows are immutable. The wrong ones were corrected by the operator path as appended revisions on 2026-12-15. Old rows keep `rule:no_entries_after_draw`.

## Trade-offs decided
- **An article no story holds may support a `yes`.** It must be written after the draw, pass the same quote check and a second pass. Other option: such an article only blocks a `no`. Not taken: the question would then end void or stay open although our record holds the report, which hides a hit the way the old rule hid it as a miss.
- **The clock is the publish time, not the time our pipeline wrote the item.** Other option: count an entry as "since the draw" when our run wrote it after the draw (the `gen-` time in `sourceKey`). Not taken: such an entry can report an event from before the draw (a late pickup), and the judge would see it as new, which risks a wrong `yes`. Cost of the choice: an entry written after the draw whose earliest source was published before it stays left out, as before. Of 98 questions past due + 3 days and drawn since 2026-10-22, 17 have such entries (25 entries); for 2 of them these are the story's only entries.
- **The story's own entries from before the draw are not shown as "before issue".** Their titles are written later than their stored time (the Supreme Court entry is stored at 18:27 UTC, before the draw, and reports the denial that came after it), so they could cause a wrong void. Only articles are shown from before the draw: an article fact keeps its first-seen title and its publish time.
- **Separate caps (12 after, 4 before)** so that articles from before the draw never push out later ones.
- **A day whose articles were not saved blocks a `no`.** Other option: accept a `no` over such a day. Not taken: the look at all feeds would be claimed for a day that was not looked at.
- **The pick reads the question and the story title.** With the question alone a short question finds too little. Checked on the 17 `yes` verdicts whose cited entry is dated from 2026-10-26: the cited entry's source article is among the 12 picked in 17 of 17.

## What it costs (the real record of the last 30 nights, 2026-11-15 to 2026-12-14)
- 1,282 drafts, 42.7 a night. 938 went to the judge (31.3 a night). 344 had no entry and called no model (11.5 a night).
- With the new bundle 221 of those 344 hold at least one item: **7.4 more judge calls a night** (least 3, most 14). 123 stay empty. The cap is unchanged, so the most that can be called is one first pass per candidate (about 43 a night) plus the second passes.
- A judged call grows from 9.3 to 14.9 items, about 3,760 to 5,870 characters of prompt. Judge input text per night grows about 1.9 times (about 118,000 to 220,000 characters, second passes not counted). No price is stated here.
- Time: the check pass took 22 seconds on the median night (most 38) against a limit of 420. Picking for 43 candidates takes under a second on the real record.
- Memory: the live Lambda peaked at 382 to 398 MB of 512 MB on the last four nights (CloudWatch, read 2026-12-15). On a laptop with the same record the new code peaks 26 MB higher (329 to 355 MB). The owner should decide on more memory before a deploy.

## Proof without a model
`scripts/no-verdict-proof.js` builds the new bundle for each of the 21 questions from the real record and prints what the judge would be shown. Result: 17 go to the judge, 4 have an empty bundle.
- Macy's: both articles of 2026-11-28 are shown as written after the draw.
- Supreme Court: "Supreme Court rejects Trump bid to block 20,000 California ballots" (published 2026-11-02 23:18 UTC) is shown as written after the draw; four articles on the request are marked "before issue".
- The 13 questions drawn before 2026-10-22: the articles of those days were not saved, so a `no` is blocked (record gap); the 4 empty bundles are among them.

## What this does not fix
- **Whatley and the Nobel document.** Our saved articles do not say that Whatley conceded, and none was saved on 2026-10-05. The way to a void now exists, but these two need the draw gate or a web check; a web check is a separate decision by the owner.
- **Midterm turnout** (`02e2f66ceaa32135a5ee`): the judge is now called, but no saved article states the comparison with 2022.
- **Questions news never answers** (a document published, the wording of a speech).
- **The judge's reading is not verified.** No model was called. The judge benchmark of 0038 is not built. Before a deploy the cases should be sent through `replay` or a local run with the new prompt.
- **Entries reach the judge as titles only** (`payload.summary` is null on every entry fact). Not changed here.

## How to undo
Revert the commits of the branch. Verdicts written under the new rules stay (immutable); they are told apart by `rule:no_entry_no_article` and by an article address in their evidence.

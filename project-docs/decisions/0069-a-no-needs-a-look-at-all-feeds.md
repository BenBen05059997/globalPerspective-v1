# 69. A `no` needs a look at our saved articles of all feeds, every candidate read; the draw day counts from the draw time; "already true at the draw" needs a quote

Status: proposed, awaiting the owner. The code and tests are on branch `claude/resolver-no-check-66bbc1`; nothing is deployed, merged or pushed, and no model was called. Items 11 to 13 and the cost figures follow the review of the branch on 2026-12-15 (the first version cut the candidates at 12 and told the judge it saw everything). Follows 0034, 0038, 0055, 0061. Amends 0038 (Amendment 2026-10-22 (2): the evidence, "nothing dated before the draw counts", `criterion_met_at_issue`), the operator decision of 2026-10-22 in the header of `gather.js`, and 0055 (which days the coverage guard reads).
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
2. **The pick uses no model** (`pick.js`). The words of the question and of its story title are weighted by how rare each is in the saved articles. An article is a candidate when it shares at least 2 of those words and at least 25% of their total weight. Every candidate is kept, strongest first; nothing is cut (item 11). The window is the day before the draw to due + 3 days.
3. **Before or after the draw is decided by the publish time, to the second.** An item published at or after the draw time counts as after, on the draw day too. An article without a publish time (`precision: day`) counts from the start of its day, so on the draw day it is "before". A question that knows only its draw day is treated as drawn at the end of that day.
4. **An article from before the draw is shown marked "before issue".** Code refuses a `yes` that cites one (`lib.js` `validateDraft`). It can only show that the event was already true.
5. **`void criterion_met_at_issue` from evidence is allowed again, with the quote rule of a `yes`:** a verbatim quote of at least 12 characters found by code in the cited item, and a second pass that agrees. Without a quote the answer is not accepted. The quote stays on the draft row; the verdict row of a void carries no evidence, as before.
6. **The rule `no` is kept only for an empty bundle:** no entry of the story since the draw and no article of any feed that matches, on any page. Its label is `rule:no_entry_no_article`, so the record tells these apart from the old unchecked ones. Any bundle with an item goes to the judge.
7. **Coverage guard (0055):** the draw day now needs a healthy Run too, and a day counts as covered only when its articles were saved (`inputs.rawDay` `present`), since the articles are now part of the evidence. Checked on the 6,225 open questions of 2026-12-14: neither rule adds a gap for any of them.
8. **Judge prompt** (`draft.js`): it gives the issue time, marks each item ("feed article", "before issue"), tells the judge to use a feed article only when it is about the same event, actor and place, and states how dates are read: "Early" in a year means January to April, "mid" May to August, "late" September to December; a period or a deadline includes its first and its last day. The Spain question is a regression case (`test/fixtures/judgeCases.json`).
9. **Unchanged:** WATCH (a feed article never makes a candidate), the nightly cap, the grace of 3 days, two agreeing passes for a `yes`, the record-gap void, no probability in the prompt, no alarm or email.
10. **No existing verdict is rewritten.** Verdict rows are immutable. The wrong ones were corrected by the operator path as appended revisions on 2026-12-15. Old rows keep `rule:no_entries_after_draw`.
11. **A `no` needs the judge's `no` to every candidate** (`gather.js` `buildBundle`, `draft.js` `draftQuestion`). The bundle is read in pages:
    - The first page holds every entry of the story, the strongest 12 articles written since the draw and the strongest 4 from before it. Every other candidate follows on pages of 16.
    - The judge answers one page at a time. On a bundle of several pages the prompt says "The items below are part k of n of what our record holds on the question. The other parts are judged separately: answer for these items only." The prompt no longer says that the items are all our record holds.
    - The next page is read as long as the answer is `no`, or a `no` that only a gap in our own record blocks. A `no` is written only when every page was read and each answered `no`. The record-gap void (0055) follows the same rule.
    - A `yes` or a void on any page is checked as before (quote found by code, second pass over the same page) and ends the reading. Any other answer ends the reading too and the question stays open.
    - Before due + 3 days a `no` is not accepted, so only the first page is read.
    - The draft row records what the judge was shown (`nEntries`, `nPicked`, `eventIds`) and `nUnread`, the candidates it was not shown. `nUnread` is 0 on every `no`.
    - There is no ceiling on the number of pages. When the run is out of time between two pages, no draft is written and the question is read again the next night (`skippedForTime`).
12. **One report, one item.**
    - An article written since the draw that is a source of one of the story's own entries (the same address) is not shown a second time. Its title and its text are shown under the entry, each unless the entry shows it already. In the record the first source address of each of the 1,641 entries with a source is the address of an article fact.
    - A source article published before the draw stays an item of its own, marked "before issue".
    - The copies of one wire story in other feeds (the same title from another feed within 48 hours) are placed behind every other candidate. They are not removed.
13. **The story's own entries do not count toward the 12.** All of them are on the first page, as live today (median 3, most 61 on a first page in the last 30 nights). The 12 and the 4 limit feed articles only.

## Trade-offs decided
- **An article no story holds may support a `yes`.** It must be written after the draw, pass the same quote check and a second pass. Other option: such an article only blocks a `no`. Not taken: the question would then end void or stay open although our record holds the report, which hides a hit the way the old rule hid it as a miss.
- **The clock is the publish time, not the time our pipeline wrote the item.** Other option: count an entry as "since the draw" when our run wrote it after the draw (the `gen-` time in `sourceKey`). Not taken: such an entry can report an event from before the draw (a late pickup), and the judge would see it as new, which risks a wrong `yes`. Cost of the choice: an entry written after the draw whose earliest source was published before it stays left out, as before. Of 98 questions past due + 3 days and drawn since 2026-10-22, 17 have such entries (25 entries); for 2 of them these are the story's only entries.
- **The story's own entries from before the draw are not shown as "before issue".** Their titles are written later than their stored time (the Supreme Court entry is stored at 18:27 UTC, before the draw, and reports the denial that came after it), so they could cause a wrong void. Only articles are shown from before the draw: an article fact keeps its first-seen title and its publish time.
- **Separate places on the first page (12 after, 4 before)** so that articles from before the draw never push out later ones.
- **Pages, not a cut and not a refusal.** A cut at 12 hides candidates: a `no` could be written although an unread article reports the event (the first version of this branch). Refusing a `no` whenever candidates are left over would keep busy stories open until they end void: in the last 30 nights 186 of the 730 questions past due + 3 days hold more than one page. Pages cost model calls only where a `no` is about to be written.
- **Further pages are read only after a `no`.** Other option: read every page until a `yes` or a void. Not taken: it costs up to 24 further calls a night instead of 3 to 7 and adds nothing against a wrong `no`. Cost of the choice: when the first page gets an unclear answer, the other pages are not read that night. Such a question can end as void `unclear after 3 drafts` with candidates unread; the draft's `nUnread` shows it. That end is a void, never a `no`, and it is the end the same question has today.
- **Copies are placed last, not removed.** The review asked to remove wire copies by title. Measured on the articles since 2026-10-22: 433 copies (the same title, another feed, within 48 hours). In 341 the two feeds give different texts, in 60 one side has no text, in 32 the texts are the same. Removing a copy would hide its text from the judge, the defect item 11 closes. Placed last, the copies cannot fill the first page, and a `no` still needs them read. Only the same title from another feed counts: one feed repeats a title for different reports (Middle East Eye "Morning update", 41 times).
- **A source published before the draw is not put under its entry.** 38 such articles on 30 of the questions drawn since 2026-10-22: the entry is stored with a time after the draw, one of its sources was published before it. Under the entry that text could carry a `yes` for a report older than the forecast.
- **Pages of 16**, the number of articles on the first page. Pages of 32 would need about a third fewer further calls (4.9 instead of 7.3 a night at most) and give the judge twice the text in one call. Not taken.
- **A day whose articles were not saved blocks a `no`.** Other option: accept a `no` over such a day. Not taken: the look at all feeds would be claimed for a day that was not looked at.
- **The pick reads the question and the story title.** With the question alone a short question finds too little. Checked on the 17 `yes` verdicts whose cited entry is dated from 2026-10-26: the cited entry's source article is among the 12 picked in 17 of 17.

## What it costs (the real record of the last 30 nights, 2026-11-15 to 2026-12-14)
No model was called: the figures come from the 1,282 saved drafts of those nights and the bundles the new code builds for them. Second passes are not counted. No price is stated here.
- **Live today:** 1,282 drafts, 42.7 a night. 938 went to the judge (31.3 a night). 344 had no entry and called no model (11.5 a night).
- **First pages:** with the new bundle 221 of those 344 hold at least one item: **7.4 more judge calls a night** (least 3, most 14), 38.6 first-page calls a night in all. 123 stay empty. A first page holds 13.1 items and about 6,030 characters (live: 9.3 items, about 3,760 characters).
- **Further pages (item 11):** of the 1,124 drafts past due + 3 days, 314 hold more than one page (186 of 730 questions; median 1 page, 9 in 10 at most 3, most 10).
  - The judge answered `no`, or a `no` blocked by a record gap, to 282 of the 903 such drafts it was shown on those nights. 53 of the 282 hold further pages: 100 pages, **3.3 more calls a night** (median night 2, most 11).
  - The 221 newly judged drafts have no answer yet. If every one answered `no`: 121 pages, 4.0 a night.
  - So **3.3 to 7.3 further calls a night** (most on one night 20), on top of the 38.6. If every first page answered `no`, which 31% did: 24.0 a night (most 64).
  - 220 of these 221 pages belong to questions with a record gap, 217 to questions drawn in October: they cannot end `no`; after a `no` to every page they end as void `record gap`. The figure falls as that backlog is settled. Of the 98 questions drawn since 2026-10-22 and past due + 3 days, 37 hold more than one page, 63 further pages in all (0.64 a question, most 5 pages).
- **Text sent to the judge a night:** live about 118,000 characters; first pages about 232,900; further pages 21,800 to 51,100. In all about 2.2 to 2.4 times the live amount.
- **Duplicates (item 12):** of 16,665 candidates in those drafts, 1,395 are the article behind one of the story's own entries and are shown under it (the first version showed them twice: 14.9 items a first page, now 13.1). 249 are copies placed last.
- **Time:** the check pass took 22 seconds on the median night (most 38) against a limit of 420. At that pace 15 more calls add about 10 seconds and the worst case above (64 pages) about 45. Building the index of 39,782 articles takes 0.27 seconds; one bundle 0.4 milliseconds on the median, 2.6 at most.
- **Memory:** the live Lambda peaked at 382 to 398 MB of 512 MB on the last four nights (CloudWatch, read 2026-12-15). On a laptop with the same record the new code peaks about 30 MB higher (329 to 360 MB). The owner should decide on more memory before a deploy.

## Proof without a model
`scripts/no-verdict-proof.js` builds the new bundle for each of the 21 questions from the real record and prints what the judge would be shown, page by page. Result: 17 go to the judge, 4 have an empty bundle; a `no` to all 17 takes 18 model calls.
- Macy's: both articles of 2026-11-28 are shown as written after the draw, on the first page. The bundle has 2 pages (7 articles from before the draw, 4 on the first page and 3 on the second).
- Supreme Court: "Supreme Court rejects Trump bid to block 20,000 California ballots" (published 2026-11-02 23:18 UTC) is shown as written after the draw; four articles on the request are marked "before issue".
- The 13 questions drawn before 2026-10-22: the articles of those days were not saved, so a `no` is blocked (record gap); the 4 empty bundles are among them.

## What this does not fix
- **Whatley and the Nobel document.** Our saved articles do not say that Whatley conceded, and none was saved on 2026-10-05. The way to a void now exists, but these two need the draw gate or a web check; a web check is a separate decision by the owner.
- **Midterm turnout** (`02e2f66ceaa32135a5ee`): the judge is now called, but no saved article states the comparison with 2022.
- **Questions news never answers** (a document published, the wording of a speech).
- **The judge's reading is not verified.** No model was called. The judge benchmark of 0038 is not built. Before a deploy the cases should be sent through `replay` or a local run with the new prompt.
- **An entry reaches the judge as its title**, and since item 12 with the title and text of those of its source articles that the pick found. The text of its other sources is in the entry fact (`sources[].snippet`) and is not shown. Not changed here.
- **An unclear answer to the first page ends the reading** (see the trade-offs): the question can end as void `unclear after 3 drafts` with candidates unread.
- **A long question on a busy story needs many pages.** Example: `a85872c75973b13bdc3d` (Saudi-led coalition strikes on Sanaa, drawn 2026-11-08, due 2027-02-06) held 105 articles since the draw and 12 from before it on 2026-12-14: 8 pages, and more by its due day. A `no` on it takes one call a page.

## How to undo
Revert the commits of the branch. Verdicts written under the new rules stay (immutable); they are told apart by `rule:no_entry_no_article` and by an article address in their evidence.

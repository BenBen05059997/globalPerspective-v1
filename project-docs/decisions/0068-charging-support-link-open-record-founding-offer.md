# 68. Charging: the $15 ask is dropped for a support link, the record is open to everyone, a founding offer opens with the first accuracy score

Status: accepted as a direction (operator, chat, 2026-12-07). Not built. The $15 and $150 plans and the member gates stay live until each build step has the operator's yes. When built, it amends 0044 (corrections gated on the action) and 0053 (member gating kept in the Lambda).
Date: 2026-12-07

## Context
- Sold today (`features/account/MembershipPage.jsx`): Monthly $15, Annual $150, through Polar. The page lists four benefits: the full self-correction history on country pages, the complete corrections ledger, following countries with "since your last visit" on the desk, and funding the work.
- Gated today in code:
  - `newsReadApi` `country_history`: a non-member gets the newest drift note and a count of the rest (`capForTier(..., 1)`).
  - `newsReadApi` `corrections_feed`: a non-member gets the newest five and the total (`CORRECTIONS_TEASER = 5`).
  - `newsRecommend` `follow_country` / `unfollow_country`: signed-in members only (403 `members_only`).
  - Frontend: `FollowButton`, `DeskFollowing` and `DeskSinceLastVisit` gate on `isMember`.
- Read 2026-12-07: `GlobalPerspectiveUserTable` holds 13 users, 1 with `tier = member`. `monitoring/ops.json` shows 0 new users in 14 days. Running cost is about $65 a month at the December rate (models $13.39 for 1 to 7 Dec, AWS $1.59 for 1 to 6 Dec; an estimate; domain, Cloudflare and tools not counted). The track record has 8 of 150 forecasts scored.
- The direction signed with the Grok bots on 2026-12-07 already says: history and proof are public, nothing quotable sits behind an account, anyone follows a story with no account. The $15 page sells the opposite.
- Prices of comparable sites, read 2026-12-07 from their public pages: World Monitor Pro $39.99 a month (tools, alerts, a licence; the dashboard is free); Ground News Vantage $99.99 a year, Premium $39.99 or $29.99 a year (two sources disagree), which is about $3 a month. None of the sites compared keeps its public record behind payment.
- Two cases checked for the opening offer: Substack requires a founding plan to cost more than the regular plans (support, not a discount); Kagi honoured its early plan only until renewal after its March 2023 price change.
- Two rounds with the Grok Bot group (Tiger, Marketing, Research and Design bots) on 2026-12-07. All four said $15 is wrong.

## Decision
The operator chose this direction ("Go with this"):

1. The $15 a month and $150 a year ask is dropped.
2. Now there is a plain support link, suggested at about $5 a month or $50 a year. It is support, not access.
3. A founding offer opens on the day the first accuracy score is published, good or bad: $3 a month or $30 a year, the price fixed for 3 years and written in the Terms, for the first 100 members, open for 30 days. No "for as long as you stay" promise.
4. Shown to everyone with no account: stories, levels and reasons, the full correction history, the ledger and the score, the change file and data files, following a story, all mail.
5. A free account holds the reader's own workspace: the Board, saved items, the country desk, follows across devices.
6. A paying member gets a say in what gets tracked, with a weekly limit and the same draw rules. It is not built.
7. A work licence for company use comes later, priced separately, shown only on About and Terms.
8. Tools are hidden, content never is. The content of a page is the same signed out, with an account and for a member. Differences live only in the action row (Follow, Pin, Save, Export) and in the reader's own spaces. A tool that needs an account still shows as a normal action; pressing it opens a small sheet that says what it does and what it needs, in plain words ("needs a free account", "for members"). No locks, blur, counters, pop-ups or text cut off mid-sentence.

## Not decided here
- Whether the founding offer is a discount ($3) or "pay what you like above a floor" (the Research Bot's preference).
- Whether pins are limited by count (12 today).
- What happens to the current member and to the two Polar products.
- The Terms wording.
- Where the support link sits. The Design Bot's proposal: under the score and ledger on the track record, on About and the footer with the running cost stated, as a link and never a filled button.
- Marketing channels (posts by hand on a move day, the Dev.to and LinkedIn schedules). Discussed in the same rounds, not part of this decision.

## Consequences
- A build is needed before anything changes for a reader:
  - `MembershipPage.jsx` plans and benefits, and the Polar products behind `POLAR_PRODUCT_MONTHLY` and `POLAR_PRODUCT_YEARLY` (`newsPolarBilling`). Billing code and config need the operator's yes each time.
  - The two depth caps in `newsReadApi` and the member check in `newsRecommend`.
  - `FollowButton`, `DeskFollowing`, `DeskSinceLastVisit`.
- Following a story with no account does not exist yet: today's follow is per country, signed-in and member-only. It belongs to the Following page work, which has no build go-ahead.
- When the gates go, `ARCHITECTURE.md` changes where it says membership "buys following countries and deeper history" and where it names the two member extras.
- Thirteen supporters at $5 a month cover the $65 a month, before payment fees (fees not checked).
- Until the build, the site still sells $15 and the gates stand.

## Source
Operator, chat, 2026-12-07: asked for a bot discussion on how to charge and market; asked whether the price is appropriate, whether to run a campaign with a cheaper start, and what to hide and show; answered "Go with this" to the direction above. Bot rounds in the Grok Bot "Global Perspective" group the same day.

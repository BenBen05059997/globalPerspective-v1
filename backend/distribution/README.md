# distribution

This group turns the day's analysed news into things readers receive: a daily brief, a weekly brief, a weekly email to
subscribers, a breaking-news alert (paused since 2026-11-06), and social posts. It serves site visitors and email subscribers; the operator
used to be emailed each breaking alert, which is off for now. It reads what the pipeline group wrote and writes briefs and alert rows that the site serves.

<!-- pipeline:begin (generated from project-docs/architecture/pipeline.json; do not edit) -->
Pipeline: 1 Ingest → 2 Stories → 3 Daily notes → 4 One reader → 5 Facts → 6 Review → 7 Views → 8 Weekly report (dropped) → **9 Delivery** → 10 Watch
This folder is stage 9: the weekly email, daily/weekly briefs, breaking alerts (paused) and social posts. Timeline: writes no facts or readings; newsDailyBrief and newsWeeklyBrief write daily_brief and weekly_brief notes (decision 0048, NOTES_PREFIX=record/); newsEmailSender runs RECORD_READS=compare against briefs views and WEEKLY_BRIEF# rows. See [ARCHITECTURE_TIMELINE.md](../../project-docs/architecture/ARCHITECTURE_TIMELINE.md).
<!-- pipeline:end -->

## Architecture

| Lambda | What it does | README |
|---|---|---|
| newsBreakingAlert | PAUSED (2026-11-06): rule disabled, `DRY_RUN=true`. When run: scores stories, proposes at most one breaking alert, emails the operator only with `DRY_RUN=false`. | [README](newsBreakingAlert/README.md) |
| newsEmailSender | Sends email by `mode`: weekly brief, breaking alert or country drift note. | [README](newsEmailSender/README.md) |
| newsDailyBrief (repo dir newsPostDevTo) | Builds the daily brief (no longer posts to Dev.to) from today's entries plus thread and country analysis. | [README](newsPostDevTo/README.md) |
| newsPostLinkedin (folder newsPostLinkedIn) | Posts new topics to LinkedIn and Bluesky, each with the topic's story card picture (the old map as fallback) and our story forecast in the text. | [README](newsPostLinkedIn/README.md) |
| newsWeeklyBrief | Writes the weekly signals brief from seven days of archives; sends no email. | [README](newsWeeklyBrief/README.md) |

## Pipeline

- [Topic selection and analysis](../pipeline/README.md) supply the briefs and social posts. Check [job names and schedules](../../scripts/functions.json) before inspecting a live rule.
- Breaking alerts are paused. Keep detection in dry run and breaking and drift subscriber emails off. A sent alert still requires confirmation before public display. See [review tools](cli/README.md).
- The [weekly email](newsEmailSender/README.md) is a separate send to subscribers. Follow the [authorization rules](../../CLAUDE.md) before enabling any sends.

## Briefs and the record

The writers store DynamoDB rows and, when `NOTES_PREFIX` is set, append [brief notes](../shared/src/briefNotes.js).
[newsStoryRecord](../record/newsStoryRecord/README.md) builds the public views. Both the [page](../../global-perspectives-starter/frontend/src/features/briefings/README.md) and [front Worker](../../cloudflare/front-worker/README.md) try those views before action fallbacks.

Changing a weekly row to `draft` alone leaves its public record intact. See [hold-weekly-brief](../record/cli/hold-weekly-brief.mjs) for the later status note and optional row update (`--row`). Omit `--write` for a dry run. The next view rebuild applies the note. See [decision 0048](../../project-docs/decisions/0048-briefs-in-the-record.md).

## Shared code

- newsBreakingAlert: `escapeHtml`, `links`, `noteReads`, `placeFilter`, `recordReads`. newsEmailSender: `escapeHtml`, `links`, `recordReads`. newsPostLinkedin: `categoryLabels`, `httpReply`, `links`, `recordReads`.
- newsDailyBrief (dir newsPostDevTo): `briefNotes` (with `notes`, `s3NoteWriter`), `categoryLabels`, `dayZero`, `jaccard`, `llm`, `noteReads`, `placeFilter`, `recordReads`, `resolveIso3`.
- newsWeeklyBrief: `archiveEntries`, `archiveReads`, `briefNotes`, `llm`, `noteReads`, `placeFilter`, `resolveIso3`.
- Each reaches them through its `src/_shared` link to `backend/shared/src`. Details: [shared README](../shared/README.md).
- Operator scripts live in [cli](cli/README.md).

## Known limits

- Subscriber breaking emails (disabled) would only include alerts a human set to `confirmed`.
- The live newsPostLinkedin env carries Mastodon, Telegram, Farcaster and Nostr settings, but the code posts only to LinkedIn and Bluesky.
- The old `newsPostDevTo` function still exists live (unscheduled, `deployBlocked`) next to `newsDailyBrief`, which deploys from the same folder.

## How to check it

```
aws events list-rules --region ap-northeast-1 --query 'Rules[?contains(Name,`Breaking`)||contains(Name,`Email`)||contains(Name,`WeeklyBrief`)].[Name,State]' --output text
aws scheduler list-schedules --region ap-northeast-1 --query 'Schedules[].[Name,State]' --output text
aws events list-targets-by-rule --rule TriggerWeeklyEmailSend --region ap-northeast-1 --query 'Targets[].[Arn,Input]' --output text
aws lambda get-function-configuration --function-name newsDailyBrief --region ap-northeast-1 --query 'Environment.Variables.NOTES_PREFIX'
aws dynamodb describe-table --table-name GlobalPerspectiveBreakingAlerts --region ap-northeast-1 --query 'Table.[TableStatus,ItemCount]'
```

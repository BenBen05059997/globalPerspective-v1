# distribution/cli

Run from the repository root. Only the two send scripts below call Resend. They send real email, including the sample. Follow [authorization rules](../../../CLAUDE.md).

## Breaking alerts

- [Review](breaking/review.js) lists candidates with `--list`. Only confirmed rows are public.
- [Send](breaking/send.js) sends a stored draft to one address and marks it `sent`. The `--force` option bypasses both confirmation and duplicate-send checks.
- [Send test](breaking/send-test.js) renders and sends a sample. Use the offline tests below to avoid delivery.

## Weekly briefs

[Review](weekly/review.js) lists drafts with `--list` and can change the DynamoDB row. For public visibility check [both the row and the record](../README.md#briefs-and-the-record).

## Invariants and limits

- `breaking/send.js` and `breaking/send-test.js` default `from` to `onboarding@resend.dev`, which Resend delivers only to the account's registered email address; other recipients require a verified `globalperspective.net` sender.

## Tests

`node --test "backend/distribution/cli/test/*.test.js"` from the repo root. Offline: each CLI runs as a child process against a fake `aws` first on PATH (`test/fakeAws.js`) and, for `send.js`, a preloaded fake `fetch` (`test/fakeFetch.js`); stdin answers are fed one per prompt. Covers `breaking/review.js` (what is listed, confirm / note / reject writes, nothing written without an explicit answer, agreement with newsRecommend `list_alerts` / `get_alert`) and `breaking/send.js`. `send-test.js` and `weekly/` have no tests.

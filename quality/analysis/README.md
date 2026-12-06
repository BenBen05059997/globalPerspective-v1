# Analysis output tests and prompt tests

Two kinds of scripts live here. The first are offline checks of the analysis libraries that stay after the Analysis Studio was retired (decision 0033): the guardrail
validator, the prompt layer and the gp-struct checker in `global-perspectives-starter/frontend/src/features/analysis-studio/lib/`.
The honesty rules (cite real sources, never invent figures, refuse on thin data) are instructions in the system prompt;
these scripts verify the model's output obeys them. Nothing here runs in the site; five of those library files are
byte-identical copies in `backend/read-api/newsSharedAnalysis/src/` (`node scripts/check-shared-sync.mjs`).
The second are the one-off model-comparison and prompt-fix tests of 2026-11-16 (see the end of this file).

## Pieces

| File | What it is |
|------|------------|
| `../../global-perspectives-starter/frontend/src/features/analysis-studio/lib/analysisValidator.js` | The guardrail checker. Pure and dependency-free; imported by these scripts and kept in sync with the share Lambda's copy. |
| `../../global-perspectives-starter/frontend/src/features/analysis-studio/lib/analysisPrompt.js` | The pure prompt layer (system prompt, lenses, context assembler, user-message builder), imported here so the eval tests the same prompt text. |
| `fixtures.mjs` | `GOLDEN` (frozen validator cases), `RICHNESS_CASES` (thin-input detector), `STRUCT_CASES` (gp-struct checker) and `LIVE_FIXTURES` (story-sets for live generation). |
| `run.mjs` | The runner. Layer A (validator), A2 (`assessRichness`) and the struct cases always; Layer B (live) with a key. |
| `compare.mjs` | A/B free-form vs grounded-lens on one story-set, full text + verdict. |
| `judge.mjs` | **Layer C** — LLM-as-judge: grades live output on faithfulness/overreach/calibration/citations/insight. Needs a key. |
| `check.mjs` | The fabrication check: a few live analyses, the validator, and a one-line faithfulness flag per case (optionally emailed). Needs a key. |
| `samples/` | Two saved example outputs (HTML) of `check.mjs`; nothing reads them. |
| `source_check.mjs` | Source-truth check: outlet corroboration (no key with `--l1-only`) and summary-vs-snippet drift (needs a key). |

## What the validator flags

| code | severity | meaning |
|------|----------|---------|
| `phantom_citation` | **error** | Cites `[n]` for a source that wasn't provided — a fabricated reference. |
| `no_citations` | warn | A long answer that anchors none of its claims. |
| `invented_figure` | warn | A `%` figure that appears nowhere in the source material. Soft (the model may round). |
| `unused_source` | info | A provided story was never referenced — coverage note, not a defect. |
| `thin_input` | info | The source material was thin; scenario specifics are lightly supported (set when the thin-input guard, `assessRichness`, is active). |

## Running

```bash
# Layer A only — validator regression, no API key, no network:
node quality/analysis/run.mjs

# Layer A + Layer B — also generate real analyses and validate them.
# The key is read from the env and passed straight to the provider; never stored/logged.
ANALYSIS_EVAL_KEY=sk-… \
ANALYSIS_EVAL_PROVIDER=deepseek \
ANALYSIS_EVAL_MODEL=deepseek-v4-pro \
  node quality/analysis/run.mjs

# A/B free-form vs grounded lens on one story-set (full text):
ANALYSIS_EVAL_KEY=sk-… node quality/analysis/compare.mjs 0 scenario

# Layer C — LLM-as-judge (semantic quality grading):
ANALYSIS_EVAL_KEY=sk-… node quality/analysis/judge.mjs
```

The **judge is a quality report, not a hard gate** — its scores are model-judged
and vary run to run. A non-zero exit means a case scored below the PASS bar
(faithfulness ≥4, overreach ≥4, no dimension <2); read the notes, don't just trust
the exit code.

`ANALYSIS_EVAL_PROVIDER` accepts any provider id from
`global-perspectives-starter/frontend/src/shared/lib/llmProviders.js` (`deepseek`,
`perplexity`, `openai`, `gemini`, `qwen`, `anthropic`); the default is `deepseek`.
`ANALYSIS_EVAL_MODEL` defaults to the first model that file lists for the provider.

- **Layer A** asserts the validator emits the exact warning codes each golden
  fixture expects. A failure here means the guardrail logic regressed.
- **Layer B** builds the real prompt, calls the model, and validates the output. A
  case **fails** only on an error-severity warning (a phantom citation). Soft
  warns (invented figure, no citations) are printed for review but don't fail —
  they're verify-flags, not breaches.

Exit code is non-zero if anything failed, so this can gate a manual pre-deploy
check (it is **not** wired into CI — this repo is intentionally CI-free).

## Model-comparison and prompt-fix tests (2026-11-16)

One-off before/after scripts from the move to Claude models (decision 0060). They are kept so a run can be repeated;
none is part of a check and none runs in the site. Each header comment has the usage line.

| File | What it is |
|------|------------|
| `claude_briefs_fetch.mjs` | Reads the public record views (`/data/record/views/*`) once into a local cache directory. Read-only GET. |
| `claude_briefs_inputs.mjs` | Rebuilds each job's prompt from the cached views with the Lambda's own prompt code (AWS SDK stubbed, no model call). |
| `claude_briefs_run.mjs` | Runs each rebuilt input on Haiku and Sonnet through the shared `chat()` with the Lambda's options; saves the raw answer, finish reason, tokens, latency and the Lambda's own checks. `VIEW_CACHE` and `OUT` set the directories. |
| `claude_briefs_judge.mjs` | Blind A/B judge: each pair in both orders, against the input the models were given. |
| `claude_briefs_tally.mjs` | Tallies the saved runs and judge answers into the report numbers. Reads `OUT` only. |
| `prompt_fixes_lib.mjs` | Shared helpers: calls go only through the shared `chat()` with an Anthropic model, the key is read from `~/.gp-anthropic-key.txt` and never printed, at most 2 calls in flight, a spend ledger with a hard stop. No AWS, no DeepSeek. |
| `prompt_fixes_agent.mjs`, `_audit`, `_drift`, `_ingest`, `_prompts`, `_resolver` | Re-run the recorded inputs of one job each (newsAgent, newsSourceAudit, newsDriftCorrector, newsIngest, the briefs and analysis jobs, newsPredictionResolver) through the Lambda's own prompt builders and checks, to compare a prompt fix before and after. |

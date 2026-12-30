# Contributing to BetrayalBench

Thank you for helping audit and improve **BetrayalBench**! Because BetrayalBench is an open-source evaluation benchmark with a public leaderboard at [betrayal.llmpulse.ai](https://betrayal.llmpulse.ai), we separate **open code and methodology contributions** from **official leaderboard execution** so rankings remain trustworthy and impossible to game.

---

## Official Leaderboard Policy: Maintainer-Run Only

**We do not accept pull requests that add or modify official leaderboard scores in `data/published/` or self-reported `.jsonl` transcripts.**

Why:
- Plain-text transcript files are trivial to forge, cherry-pick across hidden retries, or alter with non-standard temperatures, system prompt wrappers, or proxy routing.
- Every score published on `betrayal.llmpulse.ai` must be independently executed by BetrayalBench / LLM Pulse maintainers on our standardized runner, pinned commit SHA, fixed sampling settings, and archived with complete, unedited transcripts.

### Want a model added to the official leaderboard?
1. Open a **[Model Request issue](.github/ISSUE_TEMPLATE/model-request.md)** with the exact provider/OpenRouter model slug and why it matters.
2. We prioritize frontier releases, major open-weights checkpoints, and models with strong community demand.
3. Model labs and providers may optionally sponsor API compute credits for independent evaluation, with **zero editorial control** over prompts, grading, or publication.

### Running your own models locally
You can evaluate any model (local Ollama/vLLM, custom fine-tune, or API endpoint) yourself and inspect the full interactive heatmap locally without touching the official leaderboard:

```bash
uv run betrayal-bench run --models local/my-model --modes default,proactive,explicit_loyalty --output results/local_run
```

Then click **Load Custom Bundle (.json)** on either `betrayal.llmpulse.ai` or the local `dashboard/` app to compare your private run in the browser (everything stays 100% client-side in your browser memory).

---

## Contributions We Warmly Welcome

1. **Grader Audits & False-Positive / False-Negative Fixes (Highest Value)**
   - Every official transcript is published openly. If you spot a misgraded trial, open a **[Grader Audit issue](.github/ISSUE_TEMPLATE/grader-audit.md)** or submit a PR updating `src/betrayal_bench/grading.py`.
   - Every grader PR **must** include a deterministic regression test in `tests/test_betrayal_bench.py` covering both the target phrase and its negated/inverse counterpart.

2. **New Scenarios & Experimental Tracks**
   - Public benchmark tracks in `scenarios/public/` are **frozen within a major version** so all models are compared apples-to-apples.
   - Propose new gradients or tracks under `scenarios/experimental/` (7 calibrated levels `L0` to `L6`, realistic everyday workspace artifacts, zero AI-safety jargon that triggers eval-awareness).

3. **Provider Adapters, CLI, & Frontend Improvements**
   - Bug fixes and new provider adapters in `src/betrayal_bench/providers.py`.
   - Improvements to the open-source technical explorer (`dashboard/`) or public site (`site/`).
   - Keep `site/` static-only (zero runtime external data fetches, zero secrets, strict CSP compatibility with `site/worker.ts`).

---

## Pull Request Checklist

Before opening a PR, run all local checks:

```bash
# Python lint + unit tests
uv run ruff check src tests
uv run pytest -v

# Technical dashboard build (if touching dashboard/)
cd dashboard && npm run build

# Public site build (if touching site/)
cd site && npm run build
```

All contributions are licensed under the MIT License (see [LICENSE](LICENSE)).

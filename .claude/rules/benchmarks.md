---
paths:
  - "harness/**"
  - "docs/BENCHMARKS.md"
---

# Benchmark & Evaluation Rules

- Follow `benchmark-checklist`: every metric must come from a `--release` run with at least 5 repeated iterations (7+ preferred) reporting median (P50), P95, min/max range, `error_count`, `fallback_count`, dataset size, and hardware specs.
- Confirm real work executed inside the timed region (verify parsed counts, byte volumes, and valid JSON/WS frames).
- Never publish unmeasured estimates or debug-build timings.

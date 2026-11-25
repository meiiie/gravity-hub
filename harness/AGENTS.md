# harness — Evaluation, Compliance & Benchmark Discipline

- **Single owner** of automated security/compliance auditing and reproducible P50/P95 performance benchmarks.
- Must always be compiled and run with `--release` (`cargo run --release -p gravity-harness -- --all`) before publishing numbers to `docs/BENCHMARKS.md` or `README.md`.
- Every benchmark reports run count, P50, P95, min/max range, `error_count`, `fallback_count`, dataset volume, and host hardware.

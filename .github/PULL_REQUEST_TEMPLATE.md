## Summary
- What changed and why:

## Verification
- [ ] `cargo fmt --all -- --check`
- [ ] `cargo clippy --workspace --all-targets -- -D warnings`
- [ ] `cargo test --workspace`
- [ ] `pnpm -C web typecheck && pnpm -C web build`
- [ ] `cargo run --release -p gravity-harness -- --all` (attach measured numbers if perf-relevant)

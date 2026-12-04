# Third-Party Notices

GravityHub builds on the following third-party libraries and protocols:

- **Tokio** (MIT) — Async runtime for Rust
- **Axum & Tower** (MIT) — Ergonomic HTTP/WebSocket server framework
- **Serde & serde_json** (MIT / Apache-2.0) — Serialization framework
- **rusqlite** (MIT) — SQLite bindings with bundled SQLite 3
- **notify** (CC0-1.0 / Artistic-2.0) — Cross-platform OS filesystem watcher
- **rust-embed** (MIT) — Compile-time static asset embedding
- **subtle** (BSD-3-Clause) — Constant-time cryptographic comparisons
- **React 19, Vite, Tailwind CSS v4, Lucide React, marked, highlight.js** (MIT / ISC / BSD-3-Clause) — Web/Mobile PWA frontend
- **Agent Client Protocol (ACP)** — Open JSON-RPC 2.0 protocol for editor-to-agent communication

Architectural inspiration was studied from open-source community projects including `stablyai/orca` (MIT), `K9i-0/ccpocket` (MIT), and `L1M80/porta` (MIT). No third-party source code was copied into this repository.

## NekoHub public homepage

The public homepage also bundles these libraries and assets:

- **GSAP 3.13.0, including CSSPlugin** — Copyright 2008-2025, GreenSock. All rights reserved. Subject to the [GSAP Standard "No Charge" License](https://gsap.com/standard-license/), not the project's MIT license. The original proprietary notices are retained in `motion.js`.
- **anime.js 4.1.3** (MIT) — Copyright (c) 2025 Julian Garnier. The complete MIT notice accompanies the shipped bundle in [`motion-NOTICES.txt`](apps/relay/public/home-assets/motion-NOTICES.txt).
- **Bricolage Grotesque, Vietnamese subset** (SIL Open Font License 1.1) — Copyright 2022 The Bricolage Grotesque Project Authors. The full license accompanies the font in [`bricolage-OFL.txt`](apps/relay/public/home-assets/bricolage-OFL.txt).

The homepage notices are distributed with the static assets at `/home-assets/motion-NOTICES.txt`; no third-party network request is needed to read them.

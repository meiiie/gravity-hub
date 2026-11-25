"""Programmatic WCAG 2.1 sRGB contrast auditor for GravityHub Design Lab."""

from __future__ import annotations

import json
import sys
from pathlib import Path


def srgb_to_linear(channel: int) -> float:
    c = channel / 255.0
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4


def relative_luminance(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return (
        0.2126 * srgb_to_linear(r)
        + 0.7152 * srgb_to_linear(g)
        + 0.0722 * srgb_to_linear(b)
    )


def contrast_ratio(fg: str, bg: str) -> float:
    l1 = relative_luminance(fg)
    l2 = relative_luminance(bg)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


def main() -> int:
    tokens_path = Path(__file__).resolve().parents[1] / "tokens" / "design-tokens.json"
    data = json.loads(tokens_path.read_text(encoding="utf-8"))

    checks = [
        ("Primary ink on canvas", "inkPrimary", "bgCanvas", 12.0),
        ("Body prose on canvas", "inkBody", "bgCanvas", 10.0),
        ("Secondary ink on canvas", "inkSecondary", "bgCanvas", 5.5),
        ("Muted metadata on canvas", "inkMuted", "bgCanvas", 4.5),
        ("Primary ink on sidebar", "inkPrimary", "bgSidebar", 12.0),
        ("Secondary ink on sidebar", "inkSecondary", "bgSidebar", 5.5),
        ("Primary ink on user bubble", "inkPrimary", "bgUserBubble", 10.0),
        ("Primary ink on code block", "inkPrimary", "bgCodeBlock", 10.0),
        ("CTA ink on CTA fill", "ctaInk", "ctaFill", 12.0),
        ("Link on canvas", "link", "bgCanvas", 4.5),
        ("Approval ink on approval bg", "statusApprovalInk", "statusApprovalBg", 5.5),
        ("Error ink on error bg", "statusError", "statusErrorBg", 4.5),
    ]

    failures: list[str] = []
    for theme_name, palette in data["themes"].items():
        print(f"\n=== Theme: {theme_name} ({palette['label']}) ===")
        for label, fg_key, bg_key, gate in checks:
            fg, bg = palette[fg_key], palette[bg_key]
            ratio = contrast_ratio(fg, bg)
            status = "PASS" if ratio >= gate else "FAIL"
            print(f"  [{status}] {label:<30} {fg} on {bg} -> {ratio:5.2f}:1 (gate >= {gate:.1f}:1)")
            if ratio < gate:
                failures.append(f"{theme_name}:{label} ({ratio:.2f}:1 < {gate:.1f}:1)")

    if failures:
        print("\nCONTRAST AUDIT FAILED:")
        for f in failures:
            print(f"  - {f}")
        return 1

    print("\nALL WCAG CONTRAST GATES PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

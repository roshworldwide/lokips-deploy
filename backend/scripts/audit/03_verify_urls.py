#!/usr/bin/env python3
"""
verify_urls.py — Standalone URL health check for the 194 new tools
====================================================================

Runs HEAD requests in parallel against every website URL in
lokips_new_tools_v2.json and outputs a CSV of the results.

Use this to spot dead links BEFORE importing anything into Supabase.

Usage:
    pip install requests
    python3 verify_urls.py [--json PATH] [--out PATH] [--workers N]

Outputs:
    url_verification_report.csv — one row per tool with is_live and reason
"""

# `dict | None` / `tuple[...]` annotations need Python 3.10 at runtime unless
# they stay strings — macOS still ships 3.9 as `python3`.
from __future__ import annotations

import argparse
import csv
import json
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed

try:
    import requests
except ImportError:
    print("ERROR: run `pip install requests` first")
    sys.exit(1)


DEFAULT_JSON = "lokips_new_tools_v2.json"
DEFAULT_OUT  = "url_verification_report.csv"
UA = "Mozilla/5.0 (compatible; Lokips-Bot/1.0; +https://lokips.com)"

# Same verdict rule as 02_apply_audit.py: only a definitive "gone" (404/410)
# or an unresolvable host counts as dead. 403 / 429 / 503 / timeouts are
# sites that are up but refuse or throttle bots — reported as `unconfirmed`
# so a person can look, never dropped.
DEAD_STATUSES = {404, 410}


def check(tool: dict, timeout: int = 8) -> dict:
    url = tool.get("website", "")
    name = tool.get("tool_name", "")

    if not url:
        return {
            "tool_name": name, "website": "", "is_live": False,
            "status_code": "", "reason": "no URL"
        }

    try:
        r = requests.head(url, timeout=timeout, allow_redirects=True,
                          headers={"User-Agent": UA})
        # Some sites (e.g. many .gov.in) return 405 for HEAD, and one answers
        # HEAD with 404 while GET is fine — a "gone" is only believed after GET
        if r.status_code in (403, 404, 405, 410):
            r = requests.get(url, timeout=timeout, allow_redirects=True,
                             headers={"User-Agent": UA}, stream=True)
            r.close()
        return {
            "tool_name": name,
            "website":   url,
            "is_live":   r.status_code not in DEAD_STATUSES,
            "status_code": r.status_code,
            "reason":    f"HTTP {r.status_code}" + ("" if r.status_code < 400 else " (unconfirmed)"),
        }
    except requests.exceptions.ConnectionError as e:
        msg = str(e)
        dns = "NameResolutionError" in msg or "nodename nor servname" in msg or "Name or service not known" in msg
        return {
            "tool_name": name, "website": url, "is_live": not dns,
            "status_code": "", "reason": "DNS failure" if dns else "unreachable (timeout) (unconfirmed)",
        }
    except requests.RequestException as e:
        return {
            "tool_name": name, "website": url, "is_live": True,
            "status_code": "", "reason": f"{type(e).__name__} (unconfirmed)",
        }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--json",    default=DEFAULT_JSON)
    p.add_argument("--out",     default=DEFAULT_OUT)
    p.add_argument("--workers", type=int, default=20)
    args = p.parse_args()

    with open(args.json, encoding="utf-8") as f:
        tools = json.load(f)
    print(f"Loaded {len(tools)} tools from {args.json}")
    print(f"Checking with {args.workers} parallel workers...")

    results = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(check, t): t for t in tools}
        for i, fut in enumerate(as_completed(futures), 1):
            results.append(fut.result())
            if i % 25 == 0:
                print(f"  ... {i}/{len(tools)}")

    live = sum(1 for r in results if r["is_live"])
    dead = len(results) - live

    with open(args.out, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=[
            "tool_name", "website", "is_live", "status_code", "reason"])
        w.writeheader()
        w.writerows(sorted(results, key=lambda r: (r["is_live"], r["tool_name"])))

    print(f"\n{'=' * 60}")
    print(f"Live: {live} / Dead: {dead}")
    print(f"Report: {args.out}")
    print(f"{'=' * 60}")

    if dead > 0:
        print("\nDead URLs (fix or exclude before import):")
        for r in results:
            if not r["is_live"]:
                print(f"  {r['reason']:25s}  {r['tool_name']}")
                print(f"                             {r['website']}")
    unconfirmed = [r for r in results if r["is_live"] and "unconfirmed" in r["reason"]]
    if unconfirmed:
        print(f"\nUnconfirmed ({len(unconfirmed)}) — up but bot-blocked, throttled or slow; check by hand:")
        for r in unconfirmed:
            print(f"  {r['reason']:40s}  {r['tool_name']}")


if __name__ == "__main__":
    main()

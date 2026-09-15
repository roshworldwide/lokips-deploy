#!/usr/bin/env python3
"""
apply_audit.py — Lokips Web Network tool database overhaul
============================================================

Reads the two files from the audit and applies them to Supabase:
  1. lokips_tool_audit_tiers.csv     — 811 existing tools with tier tags,
     miscat suggestions, and verify_notes
  2. lokips_new_tools_v2.json        — 194 new tools to import

Run AFTER 01_lokips_migration.sql has been applied.

Usage:
    export SUPABASE_URL="https://xxxxx.supabase.co"
    export SUPABASE_SERVICE_ROLE_KEY="eyJ..."    # service_role, NOT anon
    python3 apply_audit.py --dry-run     # preview, no writes
    python3 apply_audit.py               # actually apply

Options:
    --dry-run            print what would happen, write nothing
    --skip-existing      don't touch existing 811 tools (only import new)
    --skip-new           don't import new tools (only touch existing)
    --skip-url-check     skip HEAD-request URL verification (faster)
    --refresh-existing   for new-tool names already in the DB, update their
                         description / tagline / sub_category / tier /
                         pricing_model from the JSON instead of skipping them
                         (use once the full-description JSON is available)
    --curator HANDLE     username that owns imported rows (default: lokips)
    --csv PATH           override audit CSV path
    --json PATH          override new tools JSON path

Transport: set DATABASE_URL (direct Postgres, e.g. the Supabase session
pooler) OR SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (PostgREST).

Rehearsed 2026-09-15 against a copy of production built from the audit CSV;
three fixes over the handed-over draft are marked "FIX:" below.
"""

# `dict | None` / `tuple[...]` annotations need Python 3.10 at runtime unless
# they stay strings — macOS still ships 3.9 as `python3`.
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urlparse

# Third-party libs. Install with:
#   pip install supabase requests          # Supabase REST transport
#   pip install "psycopg[binary]" requests  # direct Postgres transport (DATABASE_URL)
try:
    import requests
except ImportError:
    print("ERROR: missing dependencies. Run: pip install requests")
    sys.exit(1)

try:
    from supabase import create_client, Client
except ImportError:            # optional: only needed for the REST transport
    create_client = None
    Client = object  # type: ignore


# --------------------------------------------------------------------------
# Config
# --------------------------------------------------------------------------

DEFAULT_CSV  = "lokips_tool_audit_tiers.csv"
DEFAULT_JSON = "lokips_new_tools_v2.json"

# Existing 194-JSON tools whose descriptions confirm they're duplicates of
# something already in the 811. The audit called out one; the rest were
# domain-collision edge cases the audit said were fine to import.
KNOWN_DUPLICATES_TO_SKIP = {
    "Khan Academy Khanmigo",   # duplicate of existing "Khanmigo (Khan Academy)"
}


# --------------------------------------------------------------------------
# Supabase client
# --------------------------------------------------------------------------

class _PgQuery:
    """The slice of the supabase-py query builder this script uses
    (select / update / insert / eq / execute), run over one psycopg
    connection. Every statement autocommits, like a PostgREST call."""

    def __init__(self, conn, table: str):
        self._conn, self._table = conn, table
        self._op, self._filters = None, []

    def select(self, cols: str):
        self._op = ("select", [c.strip() for c in cols.split(",")]); return self

    def update(self, values: dict):
        self._op = ("update", values); return self

    def insert(self, row: dict):
        self._op = ("insert", row); return self

    def eq(self, col: str, val):
        self._filters.append((col, val)); return self

    def execute(self):
        from types import SimpleNamespace
        kind, payload = self._op
        where = " AND ".join(f'"{c}" = %s' for c, _ in self._filters)
        params = [v for _, v in self._filters]
        with self._conn.cursor() as cur:
            if kind == "select":
                cols = ", ".join(f'"{c}"' for c in payload)
                cur.execute(f'SELECT {cols} FROM "{self._table}"' + (f" WHERE {where}" if where else ""), params)
                names = [d[0] for d in cur.description]
                return SimpleNamespace(data=[dict(zip(names, r)) for r in cur.fetchall()])
            if kind == "update":
                sets = ", ".join(f'"{k}" = %s' for k in payload)
                cur.execute(f'UPDATE "{self._table}" SET {sets}' + (f" WHERE {where}" if where else ""),
                            list(payload.values()) + params)
                return SimpleNamespace(data=[], count=cur.rowcount)
            if kind == "insert":
                cols = ", ".join(f'"{k}"' for k in payload)
                marks = ", ".join(["%s"] * len(payload))
                cur.execute(f'INSERT INTO "{self._table}" ({cols}) VALUES ({marks})', list(payload.values()))
                return SimpleNamespace(data=[])
        raise ValueError(kind)


class PgClient:
    """Direct-Postgres stand-in for the Supabase client: `DATABASE_URL`
    instead of the service-role key. Same `.table(...)` surface."""

    def __init__(self, dsn: str):
        try:
            import psycopg
        except ImportError:
            print('ERROR: pip install "psycopg[binary]" for the DATABASE_URL transport')
            sys.exit(1)
        self._conn = psycopg.connect(dsn, autocommit=True)

    def table(self, name: str) -> _PgQuery:
        return _PgQuery(self._conn, name)


def get_client() -> Client:
    dsn = os.environ.get("DATABASE_URL")
    if dsn:
        return PgClient(dsn)
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        print("ERROR: set DATABASE_URL, or SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY env vars")
        sys.exit(1)
    if create_client is None:
        print("ERROR: pip install supabase for the Supabase transport")
        sys.exit(1)
    return create_client(url, key)


# --------------------------------------------------------------------------
# Part 1 — Apply audit to existing 811 tools
# --------------------------------------------------------------------------

def apply_audit_to_existing(sb: Client, csv_path: str, dry_run: bool) -> None:
    """
    For each existing tool row identified by id, set:
      - tier
      - category (if suggested_category is populated)
      - status = 'unverified' (if verify_note is populated)
    """
    print(f"\n[Part 1] Applying audit to existing tools from {csv_path}")

    if not os.path.exists(csv_path):
        print(f"   ERROR: {csv_path} not found"); return

    with open(csv_path, encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    print(f"   Loaded {len(rows)} audit rows")

    # FIX: 01_lokips_migration.sql Section 9 marks 10 tools 'deprecated'
    # before this runs, and 8 of them also carry a verify_note here. Writing
    # status='unverified' over them un-deprecated every one (rehearsed) —
    # deprecated is the stronger state, so it is never overwritten.
    deprecated: set = set()
    if not dry_run:
        rows_status = sb.table("tools").select("id,status").execute().data
        deprecated = {r["id"] for r in rows_status if r.get("status") == "deprecated"}

    tier_updates      = 0
    category_updates  = 0
    verify_flags      = 0
    api_calls         = 0

    for i, r in enumerate(rows, 1):
        tool_id = r["id"]
        update: dict = {}

        if r["tier"]:
            update["tier"] = r["tier"]
            tier_updates += 1

        if r["suggested_category"]:
            update["category"] = r["suggested_category"]
            category_updates += 1

        if r["verify_note"] and tool_id not in deprecated:
            update["status"] = "unverified"
            verify_flags += 1

        if not update:
            continue

        if dry_run:
            if i <= 3:
                print(f"     DRY-RUN update id={tool_id}: {update}")
        else:
            try:
                sb.table("tools").update(update).eq("id", tool_id).execute()
                api_calls += 1
            except Exception as e:
                print(f"     WARN: failed on id={tool_id}: {e}")

        if i % 100 == 0:
            print(f"   ... processed {i}/{len(rows)}")

    print(f"   Tier tags applied:            {tier_updates}")
    print(f"   Category reassignments:       {category_updates}")
    print(f"   Verify-flag status changes:   {verify_flags}")
    if not dry_run:
        print(f"   Supabase API calls made:      {api_calls}")


# --------------------------------------------------------------------------
# Part 2 — URL verification for the 194 new tools
# --------------------------------------------------------------------------

# FIX: the draft called anything >= 400 dead. Rehearsed against the 194 URLs
# that skipped 37 tools, 25 of them HTTP 403 bot-blocks on sites that are
# plainly up (Fiverr, Upwork, OpenAI, Amazon…) plus timeouts on Indian
# government portals the handoff brief itself says will fail HEAD. Only a
# definitive "gone" answer or an unresolvable host is dead; a site that is
# up but refuses bots, throttles, or is slow is imported and listed so a
# person can look.
DEAD_STATUSES = {404, 410}
UA = "Mozilla/5.0 (compatible; Lokips-Bot/1.0; +https://lokips.com)"


def head_check(url: str, timeout: int = 8) -> tuple[str, bool, str]:
    """Return (url, is_live, reason). Follows redirects."""
    try:
        r = requests.head(url, timeout=timeout, allow_redirects=True,
                          headers={"User-Agent": UA})
        # Some sites 405 or 403 on HEAD, and cybercrime.gov.in answers HEAD
        # with 404 while GET is fine — a "gone" is only believed after GET.
        if r.status_code in (403, 404, 405, 410):
            r = requests.get(url, timeout=timeout, allow_redirects=True,
                             headers={"User-Agent": UA}, stream=True)
            r.close()
        return (url, r.status_code not in DEAD_STATUSES, f"HTTP {r.status_code}")
    except requests.exceptions.ConnectionError as e:
        # A host that does not resolve is dead; one that times out is not proven so.
        msg = str(e)
        if "NameResolutionError" in msg or "nodename nor servname" in msg or "Name or service not known" in msg:
            return (url, False, "DNS failure")
        return (url, True, "unreachable (timeout) — imported, verify by hand")
    except requests.RequestException as e:
        return (url, True, f"{type(e).__name__} — imported, verify by hand"[:80])


def verify_urls(tools: list[dict], workers: int = 20) -> dict[str, tuple[bool, str]]:
    """Parallel HEAD requests. Returns {url: (is_live, reason)}."""
    print(f"\n[URL Check] Verifying {len(tools)} URLs with {workers} workers...")
    results = {}
    urls = [t["website"] for t in tools if t.get("website")]

    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(head_check, u): u for u in urls}
        for i, fut in enumerate(as_completed(futures), 1):
            url, is_live, reason = fut.result()
            results[url] = (is_live, reason)
            if i % 25 == 0:
                print(f"   ... checked {i}/{len(urls)}")

    dead = [(u, r) for u, (live, r) in results.items() if not live]
    unsure = [(u, r) for u, (live, r) in results.items() if live and not r.startswith("HTTP 2") and not r.startswith("HTTP 3")]
    print(f"   Live: {len(results) - len(dead)} / Dead: {len(dead)} / imported but unconfirmed: {len(unsure)}")

    if dead:
        print("   Dead URLs (skipping these on import):")
        for u, r in dead[:20]:
            print(f"     {r:20s}  {u}")
        if len(dead) > 20:
            print(f"     ... and {len(dead) - 20} more")
    if unsure:
        print("   Unconfirmed (bot-blocked / throttled / slow — imported, check by hand):")
        for u, r in unsure:
            print(f"     {r:40s}  {u}")

    return results


# --------------------------------------------------------------------------
# Part 3 — Import 194 new tools
# --------------------------------------------------------------------------

def slugify_id(name: str, existing_ids: set) -> str:
    """Generate an id in Lokips format: tol_<8char>_<12hex>."""
    import hashlib, random, string
    base = ''.join(c for c in name.lower() if c.isalnum())[:8].ljust(8, 'x')
    while True:
        suffix = ''.join(random.choices(string.hexdigits.lower(), k=12))
        candidate = f"tol_{base}_{suffix}"
        if candidate not in existing_ids:
            existing_ids.add(candidate)
            return candidate


def slugify(name: str) -> str:
    """Same slug rule as the API and scripts/import-tools.ts, so an imported
    tool and one published through the app can never collide on
    different-but-equivalent slugs."""
    import re
    return re.sub(r"^-+|-+$", "", re.sub(r"[^a-z0-9]+", "-", name.lower().strip()))[:60]


def resolve_curator(sb: Client, handle: str) -> str:
    """The users.id that owns imported rows — the same curator account the
    original 811 were imported under."""
    rows = sb.table("users").select("id,username").eq("username", handle).execute().data
    if not rows:
        print(f"   ERROR: curator user @{handle} not found — pass --curator <username>")
        sys.exit(1)
    return rows[0]["id"]


# The columns the JSON can refresh on a row that already exists.
REFRESHABLE = ("description", "tagline", "sub_category", "tier", "pricing_model")


def import_new_tools(sb: Client, json_path: str, dry_run: bool,
                     url_check_results: dict | None = None,
                     refresh_existing: bool = False,
                     curator: str = "lokips") -> None:
    """
    Import the 194 new tools from JSON. Skip:
      - Known duplicates (Khan Academy Khanmigo)
      - Dead URLs (if URL check ran)
      - Anything whose name already exists in the DB (or, with
        --refresh-existing, update its JSON-carried fields in place)
    """
    print(f"\n[Part 3] Importing new tools from {json_path}")

    if not os.path.exists(json_path):
        print(f"   ERROR: {json_path} not found"); return

    with open(json_path, encoding="utf-8") as f:
        new_tools = json.load(f)
    print(f"   Loaded {len(new_tools)} new tools")

    # Get existing names to avoid duplicates
    if not dry_run:
        existing = sb.table("tools").select("name,id,slug").execute()
        existing_names = {r["name"].lower().strip(): r["id"] for r in existing.data}
        existing_ids   = {r["id"] for r in existing.data}
        existing_slugs = {(r.get("slug") or "").lower() for r in existing.data}
        owner_id = resolve_curator(sb, curator)
    else:
        existing_names = {}
        existing_ids   = set()
        existing_slugs = set()
        owner_id = "(curator id)"

    imported = 0
    refreshed = 0
    skipped_dup = 0
    skipped_dead = 0
    skipped_exists = 0
    errors = 0

    for i, t in enumerate(new_tools, 1):
        name = t["tool_name"]
        url  = t.get("website", "")

        # Skip known duplicates
        if name in KNOWN_DUPLICATES_TO_SKIP:
            print(f"     SKIP duplicate: {name}")
            skipped_dup += 1
            continue

        # Skip if name already in DB — or refresh it from the JSON
        if name.lower().strip() in existing_names:
            if refresh_existing:
                fields = {
                    "description": t.get("description", ""),
                    "tagline": t.get("tagline", ""),
                    "sub_category": t.get("sub_category", ""),
                    "tier": t.get("tier"),
                    "pricing_model": t.get("pricing"),
                }
                fields = {k: v for k, v in fields.items() if k in REFRESHABLE and v not in (None, "", [])}
                if dry_run:
                    if i <= 3:
                        print(f"     DRY-RUN refresh: {name} ← {sorted(fields)}")
                else:
                    try:
                        sb.table("tools").update(fields).eq("id", existing_names[name.lower().strip()]).execute()
                        refreshed += 1
                    except Exception as e:
                        print(f"     ERROR refreshing {name}: {e}")
                        errors += 1
                continue
            print(f"     SKIP already exists: {name}")
            skipped_exists += 1
            continue

        # Skip if URL is dead
        if url_check_results and url in url_check_results:
            is_live, reason = url_check_results[url]
            if not is_live:
                print(f"     SKIP dead URL ({reason}): {name}")
                skipped_dead += 1
                continue

        # FIX: the tools table requires owner_id, slug (unique), created_at
        # and updated_at, and hides rows unless is_published = 1 — the
        # handed-over draft set none of them, so every insert failed with a
        # NOT NULL violation (rehearsed). Same shape scripts/import-tools.ts
        # writes, so an imported row is indistinguishable from an API one.
        slug = slugify(name)
        base, n = slug, 2
        while slug in existing_slugs:
            slug = f"{base}-{n}"; n += 1
        existing_slugs.add(slug)
        now_ms = int(time.time() * 1000)

        # Build the row
        row = {
            "id": slugify_id(name, existing_ids),
            "owner_id": owner_id,
            "slug": slug,
            "name": name,
            "description": t.get("description", ""),
            "tagline": t.get("tagline", ""),
            "category": t.get("category", ""),
            "sub_category": t.get("sub_category", ""),
            "website_url": url,
            "image_url": t.get("logo_url", ""),
            "tier": t.get("tier"),
            "pricing_model": t.get("pricing"),
            "status": "live",
            "source": "seed_v2",
            "publisher_name": "Lokips Official",
            "publisher_handle": "lokips",
            "is_published": 1,
            "created_at": now_ms,
            "updated_at": now_ms,
        }
        # Remove Nones/empties so Supabase doesn't overwrite defaults
        row = {k: v for k, v in row.items() if v not in (None, "", [])}

        if dry_run:
            if i <= 3:
                print(f"     DRY-RUN insert: {name} → category={row.get('category')}, tier={row.get('tier')}")
        else:
            try:
                sb.table("tools").insert(row).execute()
                imported += 1
            except Exception as e:
                print(f"     ERROR importing {name}: {e}")
                errors += 1

    print(f"\n   Imported:              {imported}")
    if refresh_existing:
        print(f"   Refreshed (existing):  {refreshed}")
    print(f"   Skipped (duplicates):  {skipped_dup}")
    print(f"   Skipped (dead URLs):   {skipped_dead}")
    print(f"   Skipped (already in):  {skipped_exists}")
    print(f"   Errors:                {errors}")


# --------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--skip-existing", action="store_true")
    p.add_argument("--skip-new", action="store_true")
    p.add_argument("--skip-url-check", action="store_true")
    p.add_argument("--refresh-existing", action="store_true")
    p.add_argument("--curator", default="lokips")
    p.add_argument("--csv",  default=DEFAULT_CSV)
    p.add_argument("--json", default=DEFAULT_JSON)
    args = p.parse_args()

    print("=" * 68)
    print("Lokips Web Network — Tool Database Overhaul")
    print("=" * 68)
    print(f"Mode: {'DRY RUN (no writes)' if args.dry_run else 'LIVE'}")

    sb = get_client() if not args.dry_run else None
    if args.dry_run:
        print("  (skipping Supabase connection in dry-run mode)")

    # Part 1 — audit existing tools
    if not args.skip_existing:
        apply_audit_to_existing(sb, args.csv, args.dry_run)
    else:
        print("\n[Part 1] SKIPPED (--skip-existing)")

    # Part 2 — verify URLs of new tools
    url_results = None
    if not args.skip_new:
        with open(args.json, encoding="utf-8") as f:
            new_tools = json.load(f)
        if not args.skip_url_check:
            url_results = verify_urls(new_tools)
        else:
            print("\n[URL Check] SKIPPED (--skip-url-check)")
    else:
        print("\n[URL Check] SKIPPED (--skip-new)")

    # Part 3 — import new tools
    if not args.skip_new:
        import_new_tools(sb, args.json, args.dry_run, url_results,
                         refresh_existing=args.refresh_existing, curator=args.curator)
    else:
        print("\n[Part 3] SKIPPED (--skip-new)")

    print("\n" + "=" * 68)
    print("Done.")
    print("=" * 68)
    if args.dry_run:
        print("This was a DRY RUN. To apply for real, rerun without --dry-run.")


if __name__ == "__main__":
    main()

"""
Lokips categorization cron job.

Runs every 10 minutes. For every hashtag that:
  - has been posted to in the last hour, AND
  - has >20 posts, AND
  - has no stored category OR its category is older than 1 hour

...it fetches 10 sample posts, runs the two-phase classifier, and writes
the result to topic_categories (upsert).

Deployment:
  - As a cron on a VM:    */10 * * * * /usr/bin/python3 /opt/lokips/cron_categorize.py
  - As an AWS Lambda:     wrap main() in a handler, trigger from EventBridge
  - As a Kubernetes CronJob: schedule: "*/10 * * * *"

Environment variables required:
  DATABASE_URL       Postgres connection string (your Supabase / AWS RDS)
  GEMINI_API_KEY     Google AI Studio key (free tier is fine to start)
"""

import os
import sys
import time
import psycopg2
from psycopg2.extras import execute_batch

from categorize_hashtag import categorize

DATABASE_URL = os.environ.get("DATABASE_URL")
BATCH_SIZE = 50               # categorize at most this many per run
MIN_POSTS_PER_HASHTAG = 20    # ignore hashtags below this volume


def fetch_hashtags_to_categorize(cur) -> list:
    """Returns list of hashtags needing (re)categorization."""
    cur.execute("""
        SELECT p.hashtag
        FROM posts p
        LEFT JOIN topic_categories tc ON tc.hashtag = p.hashtag
        WHERE p.created_at > NOW() - INTERVAL '1 hour'
          AND p.hashtag IS NOT NULL
          AND p.hashtag <> ''
          AND (tc.hashtag IS NULL OR tc.updated_at < NOW() - INTERVAL '1 hour')
        GROUP BY p.hashtag
        HAVING COUNT(*) >= %s
        ORDER BY COUNT(*) DESC
        LIMIT %s
    """, (MIN_POSTS_PER_HASHTAG, BATCH_SIZE))
    return [row[0] for row in cur.fetchall()]


def fetch_sample_posts(cur, hashtag: str, limit: int = 10) -> list:
    cur.execute("""
        SELECT content
        FROM posts
        WHERE hashtag = %s
        ORDER BY created_at DESC
        LIMIT %s
    """, (hashtag, limit))
    return [row[0] for row in cur.fetchall()]


def upsert_category(cur, hashtag: str, result: dict) -> None:
    cur.execute("""
        INSERT INTO topic_categories (hashtag, category, confidence, source, updated_at)
        VALUES (%s, %s, %s, %s, NOW())
        ON CONFLICT (hashtag)
        DO UPDATE SET category   = EXCLUDED.category,
                      confidence = EXCLUDED.confidence,
                      source     = EXCLUDED.source,
                      updated_at = NOW()
    """, (hashtag, result["category"], result["confidence"], result["source"]))


def main() -> int:
    if not DATABASE_URL:
        print("ERROR: DATABASE_URL not set", file=sys.stderr)
        return 1

    started = time.time()
    conn = psycopg2.connect(DATABASE_URL)
    conn.autocommit = False
    cur = conn.cursor()

    try:
        hashtags = fetch_hashtags_to_categorize(cur)
        print(f"[categorize] {len(hashtags)} hashtags queued")

        counts = {"phase1_rules": 0, "phase1+phase2_agree": 0,
                  "phase2_gemini": 0, "phase2_unavailable": 0, "other": 0}

        for ht in hashtags:
            try:
                sample_posts = fetch_sample_posts(cur, ht)
                result = categorize(ht, sample_posts)
                upsert_category(cur, ht, result)
                conn.commit()

                key = result["source"] if result["source"] in counts else "other"
                counts[key] += 1
                print(f"  {ht:<28} -> {result['category']:<16} [{result['source']}]")
            except Exception as e:
                conn.rollback()
                print(f"  ERROR {ht}: {e}", file=sys.stderr)

        elapsed = time.time() - started
        print(f"[categorize] done in {elapsed:.1f}s  by-source={counts}")

    finally:
        cur.close()
        conn.close()

    return 0


if __name__ == "__main__":
    sys.exit(main())

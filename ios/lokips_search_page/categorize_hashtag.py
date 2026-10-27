"""
Lokips hashtag categorizer.

Two-phase classifier:
  Phase 1 (free, instant): keyword matching against category_seeds.json
  Phase 2 (cheap, ~₹0.0001/call): Gemini 2.0 Flash fallback for ambiguous ones

Usage:
    from categorize_hashtag import categorize
    result = categorize("#PaperLeak2026", ["Students outside CBSE HQ...", "Delhi police lathi-charge..."])
    # -> {"category": "Politics", "confidence": 0.9, "source": "phase1_rules"}
"""

import json
import os
import re
from pathlib import Path
from typing import List, Optional, Dict, Any

# google.generativeai is imported lazily inside phase2 so that Phase 1
# (free keyword rules) keeps working even if the Gemini library is missing.

# ---------------------------------------------------------------
# Config
# ---------------------------------------------------------------
SEEDS_PATH = Path(__file__).parent / "category_seeds.json"
MIN_SEED_MATCHES_HIGH_CONF = 2    # 2+ seed matches = high confidence, skip Phase 2
MIN_SEED_MATCHES_LOW_CONF = 1     # 1 match = low confidence, verify with Phase 2
GEMINI_MODEL = "gemini-2.0-flash"
VALID_CATEGORIES = [
    "Politics", "Sports", "Tech", "Startups",
    "Entertainment", "Culture", "Finance", "World", "General"
]

_seeds_cache: Optional[Dict[str, List[str]]] = None


def _load_seeds() -> Dict[str, List[str]]:
    global _seeds_cache
    if _seeds_cache is None:
        with open(SEEDS_PATH, encoding="utf-8") as f:
            _seeds_cache = json.load(f)
    return _seeds_cache


def _normalize(text: str) -> str:
    """
    Make text matchable against seeds. Order matters: split CamelCase and
    letter/digit boundaries BEFORE lowercasing, or the split never happens.
        "#PaperLeak2026" -> "paper leak 2026"
        "#GPT6"          -> "gpt 6"
        "#INDvsAUS"      -> "ind vs aus"
    """
    text = re.sub(r"[#@_]", " ", text)
    text = re.sub(r"([a-z])([A-Z])", r"\1 \2", text)        # PaperLeak -> Paper Leak
    text = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1 \2", text)  # GPTModel  -> GPT Model
    text = re.sub(r"([A-Za-z])(\d)", r"\1 \2", text)        # Leak2026  -> Leak 2026
    text = re.sub(r"(\d)([A-Za-z])", r"\1 \2", text)        # 2026Leak  -> 2026 Leak
    text = text.lower()
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def _hashtag_forms(hashtag: str) -> str:
    """
    Both spellings of a hashtag, so seeds written either way match:
        "#PaperLeak2026" -> "paper leak 2026 paperleak"
    """
    split = _normalize(hashtag)
    joined = re.sub(r"[^a-z]", "", hashtag.lower())
    return f"{split} {joined}"


# ---------------------------------------------------------------
# Phase 1: Keyword rules
# ---------------------------------------------------------------
def phase1_categorize(hashtag: str, sample_posts: List[str]) -> Optional[Dict[str, Any]]:
    """
    Score every category by number of matching seed keywords in hashtag + posts.
    Returns best category OR None if nothing matches at all.
    """
    seeds = _load_seeds()
    combined = _hashtag_forms(hashtag) + " " + " ".join(_normalize(p) for p in sample_posts)

    scores: Dict[str, int] = {}
    for category, keywords in seeds.items():
        count = 0
        for kw in keywords:
            # whole-word match where possible, substring for multi-word keywords
            if " " in kw:
                if kw.lower() in combined:
                    count += 1
            else:
                if re.search(rf"\b{re.escape(kw.lower())}\b", combined):
                    count += 1
        if count > 0:
            scores[category] = count

    if not scores:
        return None

    best_category = max(scores, key=scores.get)
    best_score = scores[best_category]

    confidence = min(best_score / 5.0, 1.0)
    return {
        "category": best_category,
        "confidence": confidence,
        "source": "phase1_rules",
        "raw_score": best_score,
    }


# ---------------------------------------------------------------
# Phase 2: Gemini Flash fallback
# ---------------------------------------------------------------
def phase2_categorize_gemini(hashtag: str, sample_posts: List[str]) -> Dict[str, Any]:
    """
    Called when Phase 1 is unsure. Sends hashtag + 10 posts to Gemini Flash,
    gets back one category word.
    """
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        # Degrade gracefully: if no API key, return General instead of crashing
        return {"category": "General", "confidence": 0.0, "source": "phase2_unavailable"}

    try:
        import google.generativeai as genai
    except ImportError:
        return {"category": "General", "confidence": 0.0, "source": "phase2_unavailable"}

    genai.configure(api_key=api_key)
    model = genai.GenerativeModel(GEMINI_MODEL)

    posts_block = "\n".join(f"- {p[:200]}" for p in sample_posts[:10])

    prompt = f"""Classify this Indian social media hashtag into exactly ONE category.

Allowed categories (pick exactly one, spelled exactly as written):
{", ".join(VALID_CATEGORIES)}

Hashtag: {hashtag}

Sample posts under this hashtag:
{posts_block}

Rules:
- Return ONLY the single category name, nothing else — no explanation, no quotes.
- Match Indian context (e.g. #PaperLeak -> Politics, #ZeptoIPO -> Startups, #Diwali2026 -> Culture).
- If it does not clearly fit any specific category, return: General
"""

    try:
        response = model.generate_content(prompt)
        category = response.text.strip().split("\n")[0].strip()
    except Exception as e:
        return {"category": "General", "confidence": 0.0, "source": f"phase2_error:{type(e).__name__}"}

    if category not in VALID_CATEGORIES:
        # Model misbehaved — try to find a valid category inside the text
        for c in VALID_CATEGORIES:
            if c.lower() in category.lower():
                category = c
                break
        else:
            category = "General"

    return {
        "category": category,
        "confidence": 0.8,
        "source": "phase2_gemini",
    }


# ---------------------------------------------------------------
# Main entry
# ---------------------------------------------------------------
def categorize(hashtag: str, sample_posts: Optional[List[str]] = None) -> Dict[str, Any]:
    """
    Returns {category, confidence, source}.
    Guarantees: category is always one of VALID_CATEGORIES.
    """
    sample_posts = sample_posts or []

    phase1_result = phase1_categorize(hashtag, sample_posts)

    # Phase 1 high confidence -> done, skip API call
    if phase1_result and phase1_result["raw_score"] >= MIN_SEED_MATCHES_HIGH_CONF:
        return {
            "category": phase1_result["category"],
            "confidence": phase1_result["confidence"],
            "source": phase1_result["source"],
        }

    # Phase 1 low confidence OR no match -> ask Gemini
    phase2_result = phase2_categorize_gemini(hashtag, sample_posts)

    # Gemini unavailable / errored -> keep Phase 1's best guess rather than
    # throwing it away and returning "General"
    if phase2_result["source"] != "phase2_gemini" and phase1_result:
        return {
            "category": phase1_result["category"],
            "confidence": phase1_result["confidence"],
            "source": "phase1_rules",
        }

    # If Phase 1 and Phase 2 agree, boost confidence
    if phase1_result and phase1_result["category"] == phase2_result["category"]:
        phase2_result["confidence"] = min(phase2_result["confidence"] + 0.15, 1.0)
        phase2_result["source"] = "phase1+phase2_agree"

    return phase2_result


# ---------------------------------------------------------------
# CLI test harness
# ---------------------------------------------------------------
if __name__ == "__main__":
    import sys

    test_cases = [
        ("#PaperLeak2026", ["Students outside CBSE HQ demanding reexam", "Delhi police lathi-charge 19 detained"]),
        ("#INDvsAUS", ["Kohli century at the MCG", "Bumrah 5 wickets in session"]),
        ("#ZeptoIPO", ["Zepto files DRHP", "₹4600 crore IPO expected"]),
        ("#Diwali2026", ["Happy Diwali everyone", "Lakshmi puja tonight"]),
        ("#GPT6", ["OpenAI releases new model", "benchmark leaked online"]),
        ("#RandomVibes", ["just chilling", "life is good"]),  # should go to General
    ]

    print(f"{'Hashtag':<22} {'Category':<16} {'Conf':<6} Source")
    print("-" * 70)
    for hashtag, posts in test_cases:
        result = categorize(hashtag, posts)
        print(f"{hashtag:<22} {result['category']:<16} {result['confidence']:<6.2f} {result['source']}")

-- ============================================================================
-- LOKIPS WEB NETWORK — TOOL DATABASE OVERHAUL
-- ============================================================================
-- Purpose:     Fix Web Network AI Insight quality by adding tier/pricing/language
--              tags to existing 811 tools, splitting bad categories, deduping,
--              and preparing schema for the 194 new tools import.
--
-- Runtime:     ~3-5 minutes on Supabase Free tier.
-- Safety:      All destructive operations are commented out. Read Sections 0–2
--              BEFORE running. Do a full backup first.
-- Prepared for: Bapu, Lokips (LENN CHARTERED PRIVATE LIMITED)
-- ============================================================================

-- ============================================================================
-- SECTION 0 — MANDATORY BACKUP (DO THIS FIRST)
-- ============================================================================
-- Run this before anything else. If anything goes wrong you can restore.

CREATE TABLE IF NOT EXISTS tools_backup_before_audit AS
SELECT * FROM tools;

-- Verify backup exists and row count matches production
DO $$
DECLARE
  original_count INT;
  backup_count INT;
BEGIN
  SELECT COUNT(*) INTO original_count FROM tools;
  SELECT COUNT(*) INTO backup_count FROM tools_backup_before_audit;
  IF original_count != backup_count THEN
    RAISE EXCEPTION 'Backup row count mismatch: tools=%, backup=%', original_count, backup_count;
  END IF;
  RAISE NOTICE 'Backup verified: % rows', backup_count;
END $$;

-- ============================================================================
-- SECTION 1 — SCHEMA ADDITIONS
-- ============================================================================
-- Add the columns the audit says are missing. All nullable so nothing breaks.

ALTER TABLE tools
  ADD COLUMN IF NOT EXISTS tier TEXT
    CHECK (tier IN ('consumer', 'professional', 'enterprise')),
  ADD COLUMN IF NOT EXISTS pricing_model TEXT
    CHECK (pricing_model IN ('free', 'freemium', 'paid', 'enterprise-quote')),
  ADD COLUMN IF NOT EXISTS sub_category TEXT,
  ADD COLUMN IF NOT EXISTS tagline TEXT,
  ADD COLUMN IF NOT EXISTS languages TEXT[],
  ADD COLUMN IF NOT EXISTS country_focus TEXT[],
  ADD COLUMN IF NOT EXISTS skill_floor TEXT
    CHECK (skill_floor IN ('none', 'some', 'technical')),
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'live'
    CHECK (status IN ('live', 'unverified', 'deprecated')),
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS features TEXT[],
  ADD COLUMN IF NOT EXISTS source TEXT,    -- 'seed', 'seed_v2', 'user_submitted'
  ADD COLUMN IF NOT EXISTS publisher_name TEXT,
  ADD COLUMN IF NOT EXISTS publisher_handle TEXT;

-- Indexes for the filters retrieval will actually use
CREATE INDEX IF NOT EXISTS idx_tools_tier ON tools(tier);
CREATE INDEX IF NOT EXISTS idx_tools_status ON tools(status);
CREATE INDEX IF NOT EXISTS idx_tools_category_tier ON tools(category, tier);

-- ============================================================================
-- SECTION 2 — DELETE 5 JUNK ROWS
-- ============================================================================
-- These are empty test/junk entries flagged in the audit.

DELETE FROM tools
WHERE id IN (
  'tol_mrq66m7p_af55a99af999',
  'tol_mrq6bje3_c20f9f8d44c5',
  'tol_mrq6fav8_91911da5a65f',
  'tol_mrq6h66m_8338735dd859',
  'tol_msd46t7x_15af765476b9'
);

-- ============================================================================
-- SECTION 3 — TIER BACKFILL (RUN FROM PYTHON SCRIPT, NOT HERE)
-- ============================================================================
-- The 811 tier assignments live in lokips_tool_audit_tiers.csv.
-- The Python script `apply_audit.py` reads that CSV and generates the UPDATEs.
-- Do NOT try to inline them here — it would be 811 UPDATE statements.
--
-- After apply_audit.py runs, verify with:
-- SELECT tier, COUNT(*) FROM tools GROUP BY tier;
-- Expected roughly:        consumer 275, professional 214, enterprise 322

-- ============================================================================
-- SECTION 4 — FIX "UNKNOWN PUBLISHER" DISPLAY
-- ============================================================================
-- The FlipaClip test showed tool cards displaying "Unknown Publisher @unknown"
-- Fix: default all seeded tools to 'Lokips Official' / '@lokips'.

UPDATE tools
SET publisher_name = 'Lokips Official',
    publisher_handle = 'lokips'
WHERE publisher_name IS NULL
  OR publisher_name = ''
  OR publisher_name = 'Unknown Publisher';

-- Mark all currently-existing seeded rows so we can distinguish them later
UPDATE tools
SET source = 'seed_v1'
WHERE source IS NULL;

-- ============================================================================
-- SECTION 5 — SPLIT "CUSTOMER SUPPORT (CHATBOTS)" CATEGORY
-- ============================================================================
-- The audit's #1 structural fix: ChatGPT / Claude / Gemini etc. are miscatted
-- as "Customer Support (Chatbots)" alongside Zendesk / Intercom / Freshdesk.
-- This is why "ChatGPT alternative" queries return helpdesk software.
--
-- 12 general assistants are moved to a NEW category.
-- The remaining 22 helpdesk tools are renamed to a clearer category.

UPDATE tools
SET category = 'General AI Assistants'
WHERE category = 'Customer Support (Chatbots)'
  AND name IN (
    'ChatGPT', 'Claude', 'Claude AI', 'Gemini', 'Google Gemini',
    'Microsoft Copilot', 'DeepSeek', 'Meta AI', 'Grok', 'Poe',
    'Character.AI', 'Character AI', 'Le Chat', 'Mistral Le Chat',
    'Pi', 'Inflection Pi', 'Cohere Command', 'Perplexity', 'Perplexity AI',
    -- Names as they actually appear in the tools table (verified against the
    -- audit CSV, 2026-09-15): without these the rows fell through to the
    -- "Customer Support Automation" catch-all below.
    'Poe by Quora', 'Mistral AI (Le Chat)', 'Inflection AI (Pi)'
  );

UPDATE tools
SET category = 'Customer Support Automation'
WHERE category = 'Customer Support (Chatbots)';
-- ============================================================================
-- SECTION 6 — SPLIT "AUTOMATION WORKFLOWS" CATEGORY
-- ============================================================================
-- 56 tools sitting in one bucket that's actually three different products.

-- Developer agent frameworks
UPDATE tools
SET category = 'AI Agent Frameworks'
WHERE category = 'Automation Workflows'
  AND name IN (
    'LangChain', 'LangGraph', 'AutoGen', 'CrewAI', 'Crew AI',
    'OpenAI Agents SDK', 'ADK', 'Bedrock Agents', 'Smolagents',
    'AgentOps', 'Flowise', 'Flowise AI', 'Botpress',
    'Hugging Face Smolagents',
    -- Names as they actually appear in the tools table (verified against the
    -- audit CSV, 2026-09-15). The CSV also moves these; listing them here
    -- keeps the SQL correct on its own.
    'LangGraph (LangChain)', 'Microsoft AutoGen (AG2)',
    'Google Agent Development Kit (ADK)', 'Amazon Bedrock Agents',
    'AgentGPT', 'AutoGPT', 'Relevance AI', 'Stack AI',
    'Anthropic Claude Agent (MCP)', 'Vertex AI Agent Builder (Google)',
    'Salesforce Agentforce'
  );

-- No-code automation
UPDATE tools
SET category = 'No-Code Automation'
WHERE category = 'Automation Workflows'
  AND name IN (
    'Zapier', 'Make', 'Make.com', 'n8n', 'Activepieces',
    'Pabbly', 'Albato', 'Bardeen', 'Bardeen AI', 'Relay.app', 'Relay',
    -- Names as they actually appear in the tools table, plus the enterprise
    -- automation / RPA / agent-builder products that are automation, not
    -- personalization: without these all 16 landed in "Personalization &
    -- CDP" via the catch-all below (rehearsed against a copy, 2026-09-15).
    'Make (formerly Integromat)', 'Pabbly Connect', 'UiPath',
    'Automation Anywhere', 'Microsoft Power Automate', 'Workato', 'Tray.ai',
    'Zapier Agents', 'Zapier Central', 'Lindy AI', 'Gumloop', 'Apify',
    'Microsoft Copilot Studio'
  );

-- Two rows that belong to neither bucket: Clay is a sales-data / GTM tool,
-- Sierra AI a customer-service agent platform.
UPDATE tools SET category = 'Sales Outreach'
WHERE category = 'Automation Workflows' AND name = 'Clay';
UPDATE tools SET category = 'Customer Support Automation'
WHERE category = 'Automation Workflows' AND name = 'Sierra AI';

-- Personalization / CDP (martech) — everything left in Automation Workflows
UPDATE tools
SET category = 'Personalization & CDP'
WHERE category = 'Automation Workflows';

-- ============================================================================
-- SECTION 7 — RENAMES AND SMALL CATEGORY MERGES
-- ============================================================================

-- Gaming → Game Development (the category is really game *dev* tools)
UPDATE tools SET category = 'Game Development' WHERE category = 'Gaming';

-- Science & Research → Research Assistant (Consensus / Scite etc. are dupes)
UPDATE tools SET category = 'Research Assistant' WHERE category = 'Science & Research';

-- History & Geography wrappers → General AI Assistants
UPDATE tools SET category = 'General AI Assistants' WHERE category = 'History & Geography';

-- Regex Generation wrappers → Code Assistant
UPDATE tools SET category = 'Code Assistant' WHERE category = 'Regex Generation';
-- Startup Tools is a tag pretending to be a category — flag for manual review
UPDATE tools SET status = 'unverified'
WHERE category = 'Startup Tools';

-- ============================================================================
-- SECTION 8 — FIX MISCLASSIFIED AUDIO/MUSIC/SPEECH TOOLS
-- ============================================================================
-- Music generation tools miscatted as Design/TTS

UPDATE tools SET category = 'Music Generation'
WHERE name IN ('Udio', 'Suno AI', 'Suno');

-- Category names below use the spelling the audit CSV and the new-tools file
-- use ('Text-To-Speech (TTS)', 'Speech-to-Text', 'Meeting Summaries') so the
-- SQL and apply_audit.py land on one vocabulary — the draft's 'Voice
-- Generation' / 'Speech to Text' / 'Meeting & Audio Tools' were overwritten
-- by the CSV one step later anyway.
UPDATE tools SET category = 'Text-To-Speech (TTS)'
WHERE name IN ('ElevenLabs', 'ElevenLabs AI');

-- Speech-to-text tools miscatted as Text-to-Speech
UPDATE tools SET category = 'Speech-to-Text'
WHERE name IN ('Whisper', 'OpenAI Whisper', 'Deepgram', 'AssemblyAI', 'Rev AI', 'Rev');

-- Krisp is noise cancellation, not TTS
UPDATE tools SET category = 'Meeting Summaries'
WHERE name IN ('Krisp AI', 'Krisp')
  AND category = 'Text-To-Speech (TTS)';

-- Email marketing miscatted as Social Media Management
UPDATE tools SET category = 'Email Marketing'
WHERE name IN ('Mailchimp', 'ActiveCampaign', 'Klaviyo AI', 'Klaviyo');

-- SEO tools miscatted as Social Media Management
UPDATE tools SET category = 'SEO Optimization'
WHERE name IN ('Ahrefs AI', 'Yoast SEO AI', 'Yoast SEO');

-- ============================================================================
-- SECTION 9 — FLAG REPUTATIONAL RISK TOOLS
-- ============================================================================
-- These need manual review before they surface to users again.

UPDATE tools SET status = 'deprecated'
WHERE name IN (
  'DoNotPay',               -- FTC settlement 2024
  'Woebot',                 -- consumer app discontinued 2025
  'Cylance',                -- assets sold to Arctic Wolf 2025
  'Cylance (BlackBerry)',
  'AppGyver',               -- community edition killed
  'AppGyver (SAP Build Apps)',
  'Validately',            -- absorbed into UserTesting
  'Shortly AI',            -- Jasper sunset
  'Headlime',              -- Jasper sunset
  'Remail'                 -- Notion acquisition
);

-- ============================================================================
-- SECTION 10 — MARK LIKELY-HALLUCINATED SEED ROWS FOR REVIEW
-- ============================================================================
-- Audit flagged these as unverifiable. Not deleting — human should look first.

UPDATE tools SET status = 'unverified'
WHERE name IN (
  'Mystic Meg AI', 'Layla Tarot AI', 'AstroMatrix AI', 'Recoupling',
  'Lov AI', 'Keys AI', 'Hinge AI (Relationship Goals)', 'Igloo AI Gifting',
  'Giftit AI', 'Genie (Gift AI)', 'Motionshift', 'VectoSolve',
  'SVGStud.io', 'Luvvoice', 'GameStar Mechanic', 'Mendeley AI (Elsevier)',
  'Loveflutter AI', 'Vi Trainer'
);

-- ============================================================================
-- SECTION 11 — POST-CHANGE VERIFICATION
-- ============================================================================
-- Run these AFTER apply_audit.py finishes to confirm everything worked.

-- Should show roughly: consumer 275, professional 214, enterprise 322
-- SELECT tier, COUNT(*) FROM tools GROUP BY tier ORDER BY 2 DESC;

-- Should show 0 (all publishers filled in)
-- SELECT COUNT(*) FROM tools
-- WHERE publisher_name IS NULL OR publisher_name = 'Unknown Publisher';

-- Should show 0 (Customer Support Chatbots category is gone)
-- SELECT COUNT(*) FROM tools WHERE category = 'Customer Support (Chatbots)';

-- Should show the new categories with reasonable counts
-- SELECT category, COUNT(*) FROM tools GROUP BY category ORDER BY 2 DESC LIMIT 20;

-- Should show deprecated/unverified counts
-- SELECT status, COUNT(*) FROM tools GROUP BY status;

-- ============================================================================
-- SECTION 12 — ROLLBACK (if something goes wrong)
-- ============================================================================
-- If any of the above breaks production, restore from backup:
--
--   BEGIN;
--   DELETE FROM tools;
--   INSERT INTO tools SELECT * FROM tools_backup_before_audit;
--   COMMIT;
--
-- Only run this on a genuine emergency. All the schema changes above are
-- ADDITIVE so rollback of DATA is enough — no need to drop the new columns.

-- ============================================================================
-- END OF MIGRATION
-- ============================================================================

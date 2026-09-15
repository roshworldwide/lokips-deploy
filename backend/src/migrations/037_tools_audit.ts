import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Web Network tool-database overhaul (backend/scripts/audit, 2026-09-15).
 *
 * The AI Insight recommended Darktrace to someone asking about photo
 * backgrounds because the 811-tool catalogue had no audience tier, and
 * "ChatGPT alternative" returned helpdesk software because ChatGPT sat in
 * "Customer Support (Chatbots)" next to Zendesk. This migration is the
 * schema + category-fix half of that overhaul, verbatim from
 * scripts/audit/01_lokips_migration.sql (sections 1–2 and 4–10). The per-tool
 * tier backfill and the 194 new tools are data, applied by
 * scripts/audit/02_apply_audit.py against the same database.
 *
 * Every statement is idempotent — on a fresh database the data sections are
 * no-ops; on production they re-run harmlessly if the SQL was applied by
 * hand first (which is the documented path, since the API's migration
 * runner does not run there).
 */
export const m037: Migration = {
  version: 37,
  name: 'tools_audit',
  async up(db: Db): Promise<void> {
    await db.exec(`
      -- Section 1 of backend/scripts/audit/01_lokips_migration.sql. All nullable
      -- (status defaults to 'live') so nothing that exists breaks.
      ALTER TABLE tools
        ADD COLUMN IF NOT EXISTS tier text
          CHECK (tier IN ('consumer', 'professional', 'enterprise')),
        ADD COLUMN IF NOT EXISTS pricing_model text
          CHECK (pricing_model IN ('free', 'freemium', 'paid', 'enterprise-quote')),
        ADD COLUMN IF NOT EXISTS sub_category text,
        ADD COLUMN IF NOT EXISTS languages text[],
        ADD COLUMN IF NOT EXISTS country_focus text[],
        ADD COLUMN IF NOT EXISTS skill_floor text
          CHECK (skill_floor IN ('none', 'some', 'technical')),
        ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'live'
          CHECK (status IN ('live', 'unverified', 'deprecated')),
        ADD COLUMN IF NOT EXISTS verified_at timestamptz,
        ADD COLUMN IF NOT EXISTS features text[],
        ADD COLUMN IF NOT EXISTS source text,
        ADD COLUMN IF NOT EXISTS publisher_name text,
        ADD COLUMN IF NOT EXISTS publisher_handle text;

      CREATE INDEX IF NOT EXISTS idx_tools_tier ON tools(tier);
      CREATE INDEX IF NOT EXISTS idx_tools_status ON tools(status);
      CREATE INDEX IF NOT EXISTS idx_tools_category_tier ON tools(category, tier);

      -- Sections 2, 4–10 of scripts/audit/01_lokips_migration.sql.
      -- These are empty test/junk entries flagged in the audit.

      DELETE FROM tools
      WHERE id IN (
        'tol_mrq66m7p_af55a99af999',
        'tol_mrq6bje3_c20f9f8d44c5',
        'tol_mrq6fav8_91911da5a65f',
        'tol_mrq6h66m_8338735dd859',
        'tol_msd46t7x_15af765476b9'
      );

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

      -- Audit flagged these as unverifiable. Not deleting — human should look first.

      UPDATE tools SET status = 'unverified'
      WHERE name IN (
        'Mystic Meg AI', 'Layla Tarot AI', 'AstroMatrix AI', 'Recoupling',
        'Lov AI', 'Keys AI', 'Hinge AI (Relationship Goals)', 'Igloo AI Gifting',
        'Giftit AI', 'Genie (Gift AI)', 'Motionshift', 'VectoSolve',
        'SVGStud.io', 'Luvvoice', 'GameStar Mechanic', 'Mendeley AI (Elsevier)',
        'Loveflutter AI', 'Vi Trainer'
      );
    `);
  },
};

CREATE TABLE IF NOT EXISTS tools_backup_before_audit AS
SELECT * FROM tools;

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
  ADD COLUMN IF NOT EXISTS source TEXT,
  ADD COLUMN IF NOT EXISTS publisher_name TEXT,
  ADD COLUMN IF NOT EXISTS publisher_handle TEXT;

CREATE INDEX IF NOT EXISTS idx_tools_tier ON tools(tier);
CREATE INDEX IF NOT EXISTS idx_tools_status ON tools(status);
CREATE INDEX IF NOT EXISTS idx_tools_category_tier ON tools(category, tier);

DELETE FROM tools
WHERE id IN (
  'tol_mrq66m7p_af55a99af999',
  'tol_mrq6bje3_c20f9f8d44c5',
  'tol_mrq6fav8_91911da5a65f',
  'tol_mrq6h66m_8338735dd859',
  'tol_msd46t7x_15af765476b9'
);

UPDATE tools
SET publisher_name = 'Lokips Official',
    publisher_handle = 'lokips'
WHERE publisher_name IS NULL
  OR publisher_name = ''
  OR publisher_name = 'Unknown Publisher';

UPDATE tools
SET source = 'seed_v1'
WHERE source IS NULL;

UPDATE tools
SET category = 'General AI Assistants'
WHERE category = 'Customer Support (Chatbots)'
  AND name IN (
    'ChatGPT', 'Claude', 'Claude AI', 'Gemini', 'Google Gemini',
    'Microsoft Copilot', 'DeepSeek', 'Meta AI', 'Grok', 'Poe',
    'Character.AI', 'Character AI', 'Le Chat', 'Mistral Le Chat',
    'Pi', 'Inflection Pi', 'Cohere Command', 'Perplexity', 'Perplexity AI',
    'Poe by Quora', 'Mistral AI (Le Chat)', 'Inflection AI (Pi)'
  );

UPDATE tools
SET category = 'Customer Support Automation'
WHERE category = 'Customer Support (Chatbots)';

UPDATE tools
SET category = 'AI Agent Frameworks'
WHERE category = 'Automation Workflows'
  AND name IN (
    'LangChain', 'LangGraph', 'AutoGen', 'CrewAI', 'Crew AI',
    'OpenAI Agents SDK', 'ADK', 'Bedrock Agents', 'Smolagents',
    'AgentOps', 'Flowise', 'Flowise AI', 'Botpress',
    'Hugging Face Smolagents',
    'LangGraph (LangChain)', 'Microsoft AutoGen (AG2)',
    'Google Agent Development Kit (ADK)', 'Amazon Bedrock Agents',
    'AgentGPT', 'AutoGPT', 'Relevance AI', 'Stack AI',
    'Anthropic Claude Agent (MCP)', 'Vertex AI Agent Builder (Google)',
    'Salesforce Agentforce'
  );

UPDATE tools
SET category = 'No-Code Automation'
WHERE category = 'Automation Workflows'
  AND name IN (
    'Zapier', 'Make', 'Make.com', 'n8n', 'Activepieces',
    'Pabbly', 'Albato', 'Bardeen', 'Bardeen AI', 'Relay.app', 'Relay',
    'Make (formerly Integromat)', 'Pabbly Connect', 'UiPath',
    'Automation Anywhere', 'Microsoft Power Automate', 'Workato', 'Tray.ai',
    'Zapier Agents', 'Zapier Central', 'Lindy AI', 'Gumloop', 'Apify',
    'Microsoft Copilot Studio'
  );

UPDATE tools SET category = 'Sales Outreach'
WHERE category = 'Automation Workflows' AND name = 'Clay';
UPDATE tools SET category = 'Customer Support Automation'
WHERE category = 'Automation Workflows' AND name = 'Sierra AI';

UPDATE tools
SET category = 'Personalization & CDP'
WHERE category = 'Automation Workflows';

UPDATE tools SET category = 'Game Development' WHERE category = 'Gaming';

UPDATE tools SET category = 'Research Assistant' WHERE category = 'Science & Research';

UPDATE tools SET category = 'General AI Assistants' WHERE category = 'History & Geography';

UPDATE tools SET category = 'Code Assistant' WHERE category = 'Regex Generation';
UPDATE tools SET status = 'unverified'
WHERE category = 'Startup Tools';

UPDATE tools SET category = 'Music Generation'
WHERE name IN ('Udio', 'Suno AI', 'Suno');

UPDATE tools SET category = 'Text-To-Speech (TTS)'
WHERE name IN ('ElevenLabs', 'ElevenLabs AI');

UPDATE tools SET category = 'Speech-to-Text'
WHERE name IN ('Whisper', 'OpenAI Whisper', 'Deepgram', 'AssemblyAI', 'Rev AI', 'Rev');

UPDATE tools SET category = 'Meeting Summaries'
WHERE name IN ('Krisp AI', 'Krisp')
  AND category = 'Text-To-Speech (TTS)';

UPDATE tools SET category = 'Email Marketing'
WHERE name IN ('Mailchimp', 'ActiveCampaign', 'Klaviyo AI', 'Klaviyo');

UPDATE tools SET category = 'SEO Optimization'
WHERE name IN ('Ahrefs AI', 'Yoast SEO AI', 'Yoast SEO');

UPDATE tools SET status = 'deprecated'
WHERE name IN (
  'DoNotPay',
  'Woebot',
  'Cylance',
  'Cylance (BlackBerry)',
  'AppGyver',
  'AppGyver (SAP Build Apps)',
  'Validately',
  'Shortly AI',
  'Headlime',
  'Remail'
);

UPDATE tools SET status = 'unverified'
WHERE name IN (
  'Mystic Meg AI', 'Layla Tarot AI', 'AstroMatrix AI', 'Recoupling',
  'Lov AI', 'Keys AI', 'Hinge AI (Relationship Goals)', 'Igloo AI Gifting',
  'Giftit AI', 'Genie (Gift AI)', 'Motionshift', 'VectoSolve',
  'SVGStud.io', 'Luvvoice', 'GameStar Mechanic', 'Mendeley AI (Elsevier)',
  'Loveflutter AI', 'Vi Trainer'
);

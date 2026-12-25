-- Charan Social Studio — Unified Neon Postgres Schema
-- Combines AutoDMX DM automation + ig-publisher scheduling + AI & Safety controls

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Connected Instagram Accounts
CREATE TABLE IF NOT EXISTS accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ig_user_id TEXT NOT NULL UNIQUE,
    ig_username TEXT NOT NULL,
    login_mode TEXT NOT NULL DEFAULT 'instagram',
    encrypted_access_token TEXT NOT NULL,
    token_expires_at TIMESTAMPTZ,
    fb_page_id TEXT,
    app_id TEXT,
    encrypted_app_secret TEXT,
    webhook_account_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Comment / DM / Story Reply Automations
CREATE TABLE IF NOT EXISTS automations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID REFERENCES accounts(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    trigger_type TEXT NOT NULL DEFAULT 'comment',
    media_scope TEXT NOT NULL DEFAULT 'specific',
    media_id TEXT,
    keywords TEXT[] DEFAULT '{}'::TEXT[] NOT NULL,
    public_reply_variants TEXT[] DEFAULT '{}'::TEXT[] NOT NULL,
    message TEXT,
    links TEXT[] DEFAULT '{}'::TEXT[] NOT NULL,
    requires_follow BOOLEAN DEFAULT false NOT NULL,
    follow_prompt_message TEXT,
    ai_enabled BOOLEAN DEFAULT false NOT NULL,
    ai_intents JSONB DEFAULT '{}'::JSONB NOT NULL,
    is_active BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Contacts / Leads CRM
CREATE TABLE IF NOT EXISTS contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID REFERENCES accounts(id) ON DELETE CASCADE NOT NULL,
    igsid TEXT NOT NULL,
    username TEXT NOT NULL,
    profile_pic_url TEXT,
    follows_business BOOLEAN,
    welcomed_at TIMESTAMPTZ,
    email TEXT,
    phone TEXT,
    tags TEXT[] DEFAULT '{}'::TEXT[] NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_interaction_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (account_id, igsid)
);

-- 4. Multi-step DM Conversation State (24h window + Follow Gate)
CREATE TABLE IF NOT EXISTS conversation_state (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE NOT NULL,
    automation_id UUID REFERENCES automations(id) ON DELETE CASCADE NOT NULL,
    current_step TEXT NOT NULL,
    reprompt_count INTEGER NOT NULL DEFAULT 0,
    window_expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Message & Event Log
CREATE TABLE IF NOT EXISTS message_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE NOT NULL,
    automation_id UUID REFERENCES automations(id) ON DELETE SET NULL,
    direction TEXT NOT NULL,
    content TEXT NOT NULL,
    status TEXT,
    ai_intent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Rate-Limited Outbound DM Queue
CREATE TABLE IF NOT EXISTS send_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID REFERENCES accounts(id) ON DELETE CASCADE NOT NULL,
    contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE NOT NULL,
    automation_id UUID REFERENCES automations(id) ON DELETE SET NULL,
    payload JSONB NOT NULL,
    scheduled_for TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent BOOLEAN DEFAULT false NOT NULL,
    attempts INTEGER DEFAULT 0 NOT NULL,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Tracked Redirect Links & Click Analytics
CREATE TABLE IF NOT EXISTS tracked_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    automation_id UUID REFERENCES automations(id) ON DELETE CASCADE NOT NULL,
    original_url TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS link_clicks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    automation_id UUID REFERENCES automations(id) ON DELETE CASCADE NOT NULL,
    url TEXT NOT NULL,
    clicked_at TIMESTAMPTZ DEFAULT now()
);

-- 8. Webhook Deduplication Tables
CREATE TABLE IF NOT EXISTS processed_comments (
    comment_id TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS processed_messages (
    message_id TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Scheduled Reels, Stories, Images & Carousels (including Reel -> Story reposts)
CREATE TABLE IF NOT EXISTS scheduled_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID REFERENCES accounts(id) ON DELETE CASCADE,
    post_type TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'upload',
    source_media_id TEXT,
    media_urls TEXT[] NOT NULL,
    cover_url TEXT,
    caption TEXT,
    share_to_feed BOOLEAN NOT NULL DEFAULT true,
    fingerprint TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    scheduled_for TIMESTAMPTZ,
    container_id TEXT,
    published_media_id TEXT,
    permalink TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    is_permanent_error BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Global Account Safety, AI Classification & Welcome DM Settings
CREATE TABLE IF NOT EXISTS safety_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emergency_kill_switch BOOLEAN NOT NULL DEFAULT false,
    pause_dms BOOLEAN NOT NULL DEFAULT false,
    pause_publishing BOOLEAN NOT NULL DEFAULT false,
    dry_run_mode BOOLEAN NOT NULL DEFAULT true,
    max_dms_per_hour INTEGER NOT NULL DEFAULT 150,
    max_follow_reprompts INTEGER NOT NULL DEFAULT 2,
    strict_follow_check BOOLEAN NOT NULL DEFAULT true,
    ai_provider TEXT NOT NULL DEFAULT 'xai',
    ai_model TEXT NOT NULL DEFAULT 'grok-3-mini',
    encrypted_ai_api_key TEXT,
    welcome_dm_enabled BOOLEAN NOT NULL DEFAULT false,
    welcome_dm_message TEXT NOT NULL DEFAULT 'Hey! Thanks for messaging @charan_.exe_. Comment or reply LINK, PRICE, or DETAILS and I will send what you need!',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure a singleton settings row exists
INSERT INTO safety_settings (id)
SELECT '00000000-0000-0000-0000-000000000001'::UUID
WHERE NOT EXISTS (SELECT 1 FROM safety_settings);

-- 11. Transparent Audit Log
CREATE TABLE IF NOT EXISTS audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'info',
    action TEXT NOT NULL,
    detail JSONB DEFAULT '{}'::JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure Meta App credential columns exist on safety_settings for OAuth before account connection
ALTER TABLE safety_settings ADD COLUMN IF NOT EXISTS meta_app_id TEXT;
ALTER TABLE safety_settings ADD COLUMN IF NOT EXISTS encrypted_meta_app_secret TEXT;

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_automations_account_active ON automations(account_id, is_active);
CREATE INDEX IF NOT EXISTS idx_contacts_account_igsid ON contacts(account_id, igsid);
CREATE INDEX IF NOT EXISTS idx_message_log_created_dir ON message_log(direction, created_at);
CREATE INDEX IF NOT EXISTS idx_send_queue_pending ON send_queue(sent, scheduled_for, attempts);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_due ON scheduled_posts(status, scheduled_for);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log(created_at DESC);

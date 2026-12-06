-- Estonia Slot Finder PostgreSQL Schema (Steps 11 & 12)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS monitoring_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    representation VARCHAR(160) NOT NULL DEFAULT 'Estonian Embassy in New Delhi, India',
    service_type VARCHAR(160) NOT NULL DEFAULT 'Long-stay D-visa application',
    date_from DATE NOT NULL,
    date_to DATE NOT NULL,
    min_lead_time_hours INT NOT NULL DEFAULT 48,
    base_cadence_seconds INT NOT NULL DEFAULT 300,
    jitter_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    circuit_breaker_threshold INT NOT NULL DEFAULT 3,
    consecutive_429_count INT NOT NULL DEFAULT 0,
    backoff_seconds INT NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'STOPPED', -- ACTIVE, PAUSED, BACKOFF, STOPPED
    telegram_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    telegram_chat_id VARCHAR(64),
    email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    alert_email VARCHAR(255),
    browser_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    last_checked_at TIMESTAMPTZ,
    next_check_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS observations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES monitoring_profiles(id) ON DELETE CASCADE,
    observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source_method VARCHAR(64) NOT NULL, -- PERMITTED_ADAPTER, USER_ASSISTED_MANUAL, MOCK_SIMULATOR
    result_status VARCHAR(32) NOT NULL, -- EMPTY, SLOT_AVAILABLE, HTTP_429, ERROR
    normalized_summary TEXT NOT NULL,
    slot_date VARCHAR(64),
    raw_metadata JSONB DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS availability_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES monitoring_profiles(id) ON DELETE CASCADE,
    event_fingerprint VARCHAR(64) UNIQUE NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    slot_date VARCHAR(64) NOT NULL,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    state VARCHAR(32) NOT NULL DEFAULT 'NEW' -- NEW, NOTIFIED, SUPPRESSED_DUPLICATE, USER_VERIFIED
);

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES availability_events(id) ON DELETE CASCADE,
    channel VARCHAR(32) NOT NULL, -- TELEGRAM, EMAIL, BROWSER
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    delivery_status VARCHAR(32) NOT NULL, -- SENT, FAILED, RETRYING
    retry_count INT NOT NULL DEFAULT 0,
    error_message TEXT
);

CREATE TABLE IF NOT EXISTS audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID REFERENCES monitoring_profiles(id) ON DELETE SET NULL,
    actor VARCHAR(64) NOT NULL,
    action VARCHAR(120) NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

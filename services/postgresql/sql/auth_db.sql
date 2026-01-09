-- ====================================
-- AUTH DATABASE TABLES
-- ====================================

CREATE TABLE users (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    email varchar(64) NOT NULL UNIQUE,
    password varchar(512) NOT NULL,
    role varchar(20) DEFAULT 'user',
    refresh_token text,
    password_reset_token text,
    password_reset_expires timestamp,
    last_login timestamp
);

GRANT USAGE ON SCHEMA public TO user_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO user_auth;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO user_auth;

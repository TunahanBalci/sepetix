-- ====================================
-- STORE DATABASE TABLES
-- ====================================

CREATE TABLE IF NOT EXISTS stores (
    id uuid NOT NULL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    image_url TEXT DEFAULT '/nfs/images/stores/default.png',
    phone VARCHAR(20),
    updated_at TIMESTAMP DEFAULT NOW(),
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stores_name ON stores(name);
CREATE INDEX IF NOT EXISTS idx_stores_id ON stores(id);

GRANT USAGE ON SCHEMA public TO user_store;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO user_store;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO user_store;

-- ====================================
-- SAVED DATABASE TABLES
-- ====================================

CREATE TABLE saved (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id uuid NOT NULL
);

CREATE TABLE saved_items (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    saved_id uuid NOT NULL,
    item_id uuid NOT NULL,
    FOREIGN KEY (saved_id) REFERENCES saved(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_saved_user_id ON saved(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_items_item_id ON saved_items(item_id);

GRANT USAGE ON SCHEMA public TO user_saved;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO user_saved;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO user_saved;

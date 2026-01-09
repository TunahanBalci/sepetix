-- ====================================
-- ITEM DATABASE TABLES
-- ====================================


CREATE TABLE categories (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE items (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    store_id uuid NOT NULL,
    category_id uuid NOT NULL,
    brand VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    discount_percentage INTEGER DEFAULT 0,
    shipping_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    main_image_id uuid, 
    stock INTEGER DEFAULT 0,
    max_properties INTEGER DEFAULT 10,
    rating_count INTEGER DEFAULT 0,
    updated_at TIMESTAMP DEFAULT NOW(),
    created_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

CREATE TABLE item_images(
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    item_id uuid NOT NULL,
    image_uuid uuid NOT NULL,
    image_index VARCHAR(10), -- 'main', '2', '3', '4'
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
);

CREATE TABLE item_properties (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    item_id uuid NOT NULL,
    property_name VARCHAR(50) NOT NULL,
    property_value VARCHAR(50) NOT NULL,
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
);


CREATE INDEX IF NOT EXISTS idx_items_store_id ON items(store_id);
CREATE INDEX IF NOT EXISTS idx_items_id ON items(id);

GRANT USAGE ON SCHEMA public TO user_item;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO user_item;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO user_item;

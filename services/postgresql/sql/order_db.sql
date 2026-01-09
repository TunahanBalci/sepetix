-- ====================================
-- ORDER DATABASE TABLES
-- ====================================

CREATE TABLE status (id uuid DEFAULT gen_random_uuid() PRIMARY KEY, date TIMESTAMP DEFAULT NOW(), name VARCHAR(255) NOT NULL);
CREATE TABLE items (id uuid DEFAULT gen_random_uuid() PRIMARY KEY, name VARCHAR(255) NOT NULL, quantity INT DEFAULT 1, price NUMERIC(10, 2) NOT NULL, created_at TIMESTAMP DEFAULT NOW());
CREATE TABLE orders (id uuid DEFAULT gen_random_uuid() PRIMARY KEY, store_id uuid NOT NULL, price NUMERIC(10, 2) NOT NULL, code BIGINT DEFAULT (floor(random() * 1000000000000000)::BIGINT), user_id uuid NOT NULL, shipment_code VARCHAR(255), created_at TIMESTAMP DEFAULT NOW(), updated_at TIMESTAMP DEFAULT NOW());
CREATE TABLE order_items (id uuid DEFAULT gen_random_uuid() PRIMARY KEY, order_id uuid NOT NULL, item_id uuid NOT NULL, FOREIGN KEY (order_id) REFERENCES orders(id), FOREIGN KEY (item_id) REFERENCES items(id), status_id uuid NOT NULL, store_id uuid NOT NULL, FOREIGN KEY (status_id) REFERENCES status(id));
CREATE TABLE order_status (id uuid DEFAULT gen_random_uuid() PRIMARY KEY, order_id uuid NOT NULL, status_id uuid NOT NULL, FOREIGN KEY (order_id) REFERENCES orders(id), FOREIGN KEY (status_id) REFERENCES status(id) ON DELETE CASCADE, created_at TIMESTAMP DEFAULT NOW());

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_item_id ON order_items(item_id);
CREATE INDEX IF NOT EXISTS idx_orders_store_id ON orders(store_id);
CREATE INDEX IF NOT EXISTS idx_order_status_order_id ON order_status(order_id);
CREATE INDEX IF NOT EXISTS idx_order_status_status_id ON order_status(status_id);

GRANT USAGE ON SCHEMA public TO user_order;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO user_order;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO user_order;

-- Seed initial statuses
INSERT INTO status (name)
SELECT s FROM (VALUES
	('Created'),
	('Awaiting Shipment'),
	('On the Road'),
	('Completed'),
	('Cancelled')
) AS v(s)
WHERE NOT EXISTS (SELECT 1 FROM status WHERE name = v.s);
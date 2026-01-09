#!/bin/bash
set -e

echo "Starting setup for all microservice databases..."

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
-- ====================================
-- AUTH MICROSERVICE DATABASE SETUP
-- ====================================
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${AUTH_DB_USER}') THEN
        CREATE ROLE ${AUTH_DB_USER} WITH LOGIN PASSWORD '${AUTH_DB_PASSWORD}';
    END IF;
END
\$\$;
DROP DATABASE IF EXISTS ${AUTH_DB_NAME};
CREATE DATABASE ${AUTH_DB_NAME} WITH OWNER ${AUTH_DB_USER};
REVOKE CONNECT ON DATABASE ${AUTH_DB_NAME} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${AUTH_DB_NAME} TO ${AUTH_DB_USER};
EOSQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
-- ====================================
-- CART MICROSERVICE DATABASE SETUP
-- ====================================
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${CART_DB_USER}') THEN
        CREATE ROLE ${CART_DB_USER} WITH LOGIN PASSWORD '${CART_DB_PASSWORD}';
    END IF;
END
\$\$;
DROP DATABASE IF EXISTS ${CART_DB_NAME};
CREATE DATABASE ${CART_DB_NAME} WITH OWNER ${CART_DB_USER};
REVOKE CONNECT ON DATABASE ${CART_DB_NAME} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${CART_DB_NAME} TO ${CART_DB_USER};
EOSQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
-- ====================================
-- ITEM MICROSERVICE DATABASE SETUP
-- ====================================
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${ITEM_DB_USER}') THEN
        CREATE ROLE ${ITEM_DB_USER} WITH LOGIN PASSWORD '${ITEM_DB_PASSWORD}';
    END IF;
END
\$\$;
DROP DATABASE IF EXISTS ${ITEM_DB_NAME};
CREATE DATABASE ${ITEM_DB_NAME} WITH OWNER ${ITEM_DB_USER};
REVOKE CONNECT ON DATABASE ${ITEM_DB_NAME} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${ITEM_DB_NAME} TO ${ITEM_DB_USER};
EOSQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
-- ====================================
-- ORDER MICROSERVICE DATABASE SETUP
-- ====================================
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${ORDER_DB_USER}') THEN
        CREATE ROLE ${ORDER_DB_USER} WITH LOGIN PASSWORD '${ORDER_DB_PASSWORD}';
    END IF;
END
\$\$;
DROP DATABASE IF EXISTS ${ORDER_DB_NAME};
CREATE DATABASE ${ORDER_DB_NAME} WITH OWNER ${ORDER_DB_USER};
REVOKE CONNECT ON DATABASE ${ORDER_DB_NAME} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${ORDER_DB_NAME} TO ${ORDER_DB_USER};
EOSQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
-- ====================================
-- REVIEW MICROSERVICE DATABASE SETUP
-- ====================================
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${REVIEW_DB_USER}') THEN
        CREATE ROLE ${REVIEW_DB_USER} WITH LOGIN PASSWORD '${REVIEW_DB_PASSWORD}';
    END IF;
END
\$\$;
DROP DATABASE IF EXISTS ${REVIEW_DB_NAME};
CREATE DATABASE ${REVIEW_DB_NAME} WITH OWNER ${REVIEW_DB_USER};
REVOKE CONNECT ON DATABASE ${REVIEW_DB_NAME} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${REVIEW_DB_NAME} TO ${REVIEW_DB_USER};
EOSQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
-- ====================================
-- SAVED MICROSERVICE DATABASE SETUP
-- ====================================
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${SAVED_DB_USER}') THEN
        CREATE ROLE ${SAVED_DB_USER} WITH LOGIN PASSWORD '${SAVED_DB_PASSWORD}';
    END IF;
END
\$\$;
DROP DATABASE IF EXISTS ${SAVED_DB_NAME};
CREATE DATABASE ${SAVED_DB_NAME} WITH OWNER ${SAVED_DB_USER};
REVOKE CONNECT ON DATABASE ${SAVED_DB_NAME} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${SAVED_DB_NAME} TO ${SAVED_DB_USER};
EOSQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
-- ====================================
-- STORE MICROSERVICE DATABASE SETUP
-- ====================================
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${STORE_DB_USER}') THEN
        CREATE ROLE ${STORE_DB_USER} WITH LOGIN PASSWORD '${STORE_DB_PASSWORD}';
    END IF;
END
\$\$;
DROP DATABASE IF EXISTS ${STORE_DB_NAME};
CREATE DATABASE ${STORE_DB_NAME} WITH OWNER ${STORE_DB_USER};
REVOKE CONNECT ON DATABASE ${STORE_DB_NAME} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${STORE_DB_NAME} TO ${STORE_DB_USER};
EOSQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
-- ====================================
-- USER MICROSERVICE DATABASE SETUP
-- ====================================
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${USER_DB_USER}') THEN
        CREATE ROLE ${USER_DB_USER} WITH LOGIN PASSWORD '${USER_DB_PASSWORD}';
    END IF;
END
\$\$;
DROP DATABASE IF EXISTS ${USER_DB_NAME};
CREATE DATABASE ${USER_DB_NAME} WITH OWNER ${USER_DB_USER};
REVOKE CONNECT ON DATABASE ${USER_DB_NAME} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${USER_DB_NAME} TO ${USER_DB_USER};
EOSQL

echo "All database users and databases created successfully!"

# ====================================
# EXECUTE SQL FOR EACH DATABASE
# ====================================
SCRIPT_DIR="/docker-entrypoint-initdb.d"

declare -A db_sql_files=(
    ["auth_db"]="sql/auth_db.sql"
    ["cart_db"]="sql/cart_db.sql"
    ["item_db"]="sql/item_db.sql"
    ["order_db"]="sql/order_db.sql"
    ["review_db"]="sql/review_db.sql"
    ["saved_db"]="sql/saved_db.sql"
    ["store_db"]="sql/store_db.sql"
    ["user_db"]="sql/user_db.sql"
)

for database in "${!db_sql_files[@]}"; do
    sql_file="${db_sql_files[$database]}"
    echo "Setting up $database from $sql_file"
    
    if [ -f "$SCRIPT_DIR/$sql_file" ]; then
        psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$database" -f "$SCRIPT_DIR/$sql_file"
        echo "$database setup - OK"
    else
        echo "WARN: SQL file $SCRIPT_DIR/$sql_file not found for $database"
    fi
done

echo "All databases are set up"
#!/bin/bash
set -e

echo "Starting cart service initialization..."

# Check if we need to wait for database
if [ "${WAIT_FOR_DB}" = "true" ]; then
  echo "Waiting for database to be ready..."
  
  # Default database connection parameters
  DB_HOST=${PG_HOST}
  DB_PORT=${PG_PORT}
  DB_USER=${PG_USER}
  
  # Wait for PostgreSQL
  until pg_isready -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER"; do
    echo "Database is unavailable - sleeping for 2 seconds"
    sleep 2
  done
  
  echo "Database is ready!"
  
  # Run database setup if requested
  if [ "${SETUP_DB}" = "true" ]; then
    echo "Setting up database schema..."
    bash setup-db.sh
    echo "Database setup completed!"
  fi
fi

# Start the application
echo "Starting cart service..."
exec "$@"

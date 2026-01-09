
CONTAINER_NAME="sepetix-dev-postgres-1"

DB_NAME="item_db"
DB_USER="postgres" 

NEW_CATEGORY_NAME="collectibles_and_antiques"

echo "Attempting to add new category: '$NEW_CATEGORY_NAME' to database '$DB_NAME'..."

docker exec -i "$CONTAINER_NAME" psql -U "$DB_USER" -d "$DB_NAME" <<EOF
DO \$\$
BEGIN
   IF NOT EXISTS (SELECT 1 FROM categories WHERE name = '${NEW_CATEGORY_NAME}') THEN
      INSERT INTO categories (name) VALUES ('${NEW_CATEGORY_NAME}');
      RAISE NOTICE 'Category ''${NEW_CATEGORY_NAME}'' added successfully.';
   ELSE
      RAISE NOTICE 'Category ''${NEW_CATEGORY_NAME}'' already exists. Skipping.';
   END IF;
END
\$\$;
EOF

if [ $? -eq 0 ]; then
  echo "Script finished successfully."
else
  echo "Error: Failed to execute command in Docker container '$CONTAINER_NAME'." >&2
fi

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Pool } = require('pg');

const testDbConfig = {
  user: process.env.TEST_PG_USER || 'user_saved_test',
  host: process.env.TEST_PG_HOST || 'localhost',
  database: process.env.TEST_PG_DATABASE || 'saved_db_test',
  password: process.env.TEST_PG_PASSWORD || 'test_databasepassword123',
  port: process.env.TEST_PG_PORT || 5432,
};

let testPool;

const setupTestDatabase = async () => {
  if (!testPool) {
    testPool = new Pool(testDbConfig);
  }

  const createTables = `
    CREATE TABLE IF NOT EXISTS saved (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id uuid NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_items (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      saved_id uuid NOT NULL,
      item_id uuid NOT NULL,
      FOREIGN KEY (saved_id) REFERENCES saved(id) ON DELETE CASCADE
    );
  `;
  
  await testPool.query(createTables);
  
  return testPool;
};

const cleanupTestDatabase = async () => {
  if (testPool) {
    await testPool.query('DELETE FROM saved_items');
    await testPool.query('DELETE FROM saved');
  }
};

const closeTestDatabase = async () => {
  if (testPool) {
    await testPool.end();
    testPool = null;
  }
};

// Generate test UUIDs
const generateTestUUID = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
};

const getTestPool = () => testPool;

module.exports = {
  setupTestDatabase,
  cleanupTestDatabase,
  closeTestDatabase,
  testDbConfig,
  generateTestUUID,
  getTestPool
};

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Pool } = require('pg');

const testDbConfig = {
  user: process.env.TEST_PG_USER || 'user_item_test',
  host: process.env.TEST_PG_HOST || 'localhost',
  database: process.env.TEST_PG_DATABASE || 'item_db_test',
  password: process.env.TEST_PG_PASSWORD || 'test_databasepassword123',
  port: process.env.TEST_PG_PORT || 5432,
};

let testPool;

const setupTestDatabase = async () => {
  if (!testPool) {
    testPool = new Pool(testDbConfig);
  }

  const createTables = `
    CREATE TABLE IF NOT EXISTS items (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      store_id uuid NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT NOT NULL,
      main_image_id uuid NOT NULL,
      stock INTEGER DEFAULT 0,
      updated_at TIMESTAMP DEFAULT NOW(),
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS item_images(
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      item_id uuid REFERENCES items(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL
    );
  `;
  
  await testPool.query(createTables);
  
  return testPool;
};

const cleanupTestDatabase = async () => {
  if (testPool) {
    await testPool.query('DELETE FROM item_images');
    await testPool.query('DELETE FROM items');
  }
};

const closeTestDatabase = async () => {
  if (testPool) {
    await testPool.end();
    testPool = null;
  }
};

const getTestPool = () => testPool;

const originalConsoleError = console.error;
console.error = (...args) => {
  const message = args[0]?.toString() || '';
  if (!message.includes('CREATE ITEM ERROR') && 
      !message.includes('UPDATE ITEM ERROR') && 
      !message.includes('DELETE ITEM ERROR') &&
      !message.includes('GET ITEM ERROR') &&
      !message.includes('LIST ITEMS ERROR') &&
      !message.includes('REDUCE STOCK ERROR') &&
      !message.includes('GET STORE ITEMS ERROR')) {
    originalConsoleError(...args);
  }
};

module.exports = {
  setupTestDatabase,
  cleanupTestDatabase,
  closeTestDatabase,
  getTestPool,
  testDbConfig,
};

jest.setTimeout(15000);

beforeAll(async () => {
  await setupTestDatabase();
});

beforeEach(async () => {
  await cleanupTestDatabase();
});

afterAll(async () => {
  console.error = originalConsoleError;
  await closeTestDatabase();
  try {
    const { pool } = require('../app');
    if (pool && typeof pool.end === 'function') {
      await pool.end();
    }
  } catch (e) {
  }
});

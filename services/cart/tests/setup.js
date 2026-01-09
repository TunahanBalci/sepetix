const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Pool } = require('pg');

const testDbConfig = {
  user: process.env.TEST_PG_USER || 'user_cart_test',
  host: process.env.TEST_PG_HOST || 'localhost',
  database: process.env.TEST_PG_DATABASE || 'cart_db_test',
  password: process.env.TEST_PG_PASSWORD || 'test_databasepassword123',
  port: process.env.TEST_PG_PORT || 5432,
};

let testPool;

const setupTestDatabase = async () => {
  if (!testPool) {
    testPool = new Pool(testDbConfig);
  }

  // Drop existing tables to ensure clean state
  const dropTables = `
    DROP TABLE IF EXISTS cart_items CASCADE;
    DROP TABLE IF EXISTS carts CASCADE;
  `;

  const createTables = `
    CREATE TABLE carts (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      user_id uuid NOT NULL
    );

    CREATE TABLE cart_items (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      item_id uuid NOT NULL,
      cart_id uuid NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE
    );
  `;
  
  await testPool.query(dropTables);
  await testPool.query(createTables);
  
  return testPool;
};

const cleanupTestDatabase = async () => {
  if (testPool) {
    await testPool.query('DELETE FROM cart_items');
    await testPool.query('DELETE FROM carts');
  }
};

const closeTestDatabase = async () => {
  if (testPool) {
    await testPool.end();
    testPool = null;
  }
};

const getTestPool = () => testPool;

// Suppress console.error for expected error scenarios in tests
const originalConsoleError = console.error;
console.error = (...args) => {
  const message = args[0]?.toString() || '';
  if (!message.includes('ADD TO CART ERROR') && 
      !message.includes('REMOVE FROM CART ERROR') && 
      !message.includes('UPDATE CART ITEM ERROR') &&
      !message.includes('GET CART ERROR') &&
      !message.includes('CHECKOUT ERROR')) {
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
    // Ignore cleanup errors
  }
});

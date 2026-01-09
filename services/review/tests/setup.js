const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Pool } = require('pg');

const testDbConfig = {
  user: process.env.TEST_PG_USER || 'user_review_test',
  host: process.env.TEST_PG_HOST || 'localhost',
  database: process.env.TEST_PG_DATABASE || 'review_db_test',
  password: process.env.TEST_PG_PASSWORD || 'test_databasepassword123',
  port: process.env.TEST_PG_PORT || 5432,
};

let testPool;

const setupTestDatabase = async () => {
  if (!testPool) {
    testPool = new Pool(testDbConfig);
  }

  const createTables = `
    CREATE TABLE IF NOT EXISTS reviews (
      id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
      rating INTEGER NOT NULL CHECK (rating >= 0 AND rating <= 5),
      comment TEXT NOT NULL CHECK (LENGTH(comment) <= 500),
      user_id uuid NOT NULL,
      item_id uuid NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `;
  
  await testPool.query(createTables);
  
  return testPool;
};

const cleanupTestDatabase = async () => {
  if (testPool) {
    await testPool.query('DELETE FROM reviews');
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
  if (!message.includes('CREATE REVIEW ERROR') && 
      !message.includes('DELETE REVIEW ERROR') &&
      !message.includes('GET USER REVIEWS ERROR') &&
      !message.includes('GET ITEM REVIEWS ERROR')) {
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

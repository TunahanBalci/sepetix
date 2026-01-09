const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Pool } = require('pg');
const fs = require('fs');

// Test database configuration
const testDbConfig = {
  user: process.env.TEST_PG_USER,
  host: process.env.TEST_PG_HOST,
  database: process.env.TEST_PG_DATABASE,
  password: process.env.TEST_PG_PASSWORD,
  port: process.env.TEST_PG_PORT,
};

let testPool;

const setupTestDatabase = async () => {
  if (!testPool) {
    testPool = new Pool(testDbConfig);
  }

  // Instead of loading schema.sql, run setup-test-db.sh before tests to prepare the DB
  // You may want to check DB connection here, but do not load schema.sql
  return testPool;
};

const cleanupTestDatabase = async () => {
  if (testPool) {
    await testPool.query('DELETE FROM stores');
  }
};

const closeTestDatabase = async () => {
  if (testPool) {
    await testPool.end();
    testPool = null;
  }
};

const originalConsoleError = console.error;
console.error = (...args) => {
  if (!args[0]?.includes('CREATE STORE ERROR') && 
      !args[0]?.includes('UPDATE STORE ERROR') && 
      !args[0]?.includes('DELETE STORE ERROR') &&
      !args[0]?.includes('GET STORE ERROR') &&
      !args[0]?.includes('GET STORES ERROR')) {
    originalConsoleError(...args);
  }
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
    // ignore if app js or pool not available
  }
});

module.exports = {
  setupTestDatabase,
  cleanupTestDatabase,
  closeTestDatabase,
  testDbConfig,
  getTestPool: () => testPool
};

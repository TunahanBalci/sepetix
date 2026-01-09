const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Pool } = require('pg');

const testDbConfig = {
  user: process.env.TEST_PG_USER || 'user_user_test',
  host: process.env.TEST_PG_HOST || 'localhost',
  database: process.env.TEST_PG_DATABASE || 'user_db_test',
  password: process.env.TEST_PG_PASSWORD || 'test_databasepassword123',
  port: process.env.TEST_PG_PORT || 5432,
};

let testPool;

const setupTestDatabase = async () => {
  if (!testPool) {
    testPool = new Pool(testDbConfig);
  }
  // No table creation, just connect to existing test database
  return testPool;
};

const cleanupTestDatabase = async () => {
  if (testPool) {
    await testPool.query('DELETE FROM addresses');
    await testPool.query('DELETE FROM users');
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
  if (!message.includes('CREATE USER ERROR') && 
      !message.includes('UPDATE USER ERROR') && 
      !message.includes('DELETE USER ERROR') &&
      !message.includes('GET USER ERROR') &&
      !message.includes('CREATE ADDRESS ERROR') &&
      !message.includes('UPDATE ADDRESS ERROR') &&
      !message.includes('DELETE ADDRESS ERROR')) {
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

const request = require('supertest');
const { app, setPool } = require('../app');
const { 
  setupTestDatabase, 
  cleanupTestDatabase, 
  closeTestDatabase,
  generateTestUUID 
} = require('./setup');

describe('Basic Tests for Saved Service', () => {
  let testPool;

  beforeAll(async () => {
    testPool = await setupTestDatabase();
    setPool(testPool);
  });

  beforeEach(async () => {
    await cleanupTestDatabase();
  });

  afterAll(async () => {
    await closeTestDatabase();
  });

  describe('Basic Functionality', () => {
    test('should pass a simple arithmetic test', () => {
      expect(1 + 1).toBe(2);
      expect(2 * 3).toBe(6);
      expect(10 / 2).toBe(5);
    });

    test('should handle string operations', () => {
      expect('hello' + ' world').toBe('hello world');
      expect('test'.length).toBe(4);
      expect('TEST'.toLowerCase()).toBe('test');
    });

    test('should handle array operations', () => {
      const arr = [1, 2, 3];
      expect(arr.length).toBe(3);
      expect(arr.includes(2)).toBe(true);
      expect(arr.find(x => x > 2)).toBe(3);
    });

    test('should handle object operations', () => {
      const obj = { name: 'test', value: 42 };
      expect(obj.name).toBe('test');
      expect(obj.value).toBe(42);
      expect(Object.keys(obj)).toEqual(['name', 'value']);
    });
  });

  describe('Service Health Check', () => {
    test('should return healthy status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toEqual({
        status: 'OK',
        timestamp: expect.any(String)
      });
      expect(new Date(response.body.timestamp)).toBeInstanceOf(Date);
    });
  });

  describe('UUID Generation and Validation', () => {
    test('should generate valid test UUIDs', () => {
      const uuid = generateTestUUID();
      expect(uuid).toBeDefined();
      expect(typeof uuid).toBe('string');
      expect(uuid.length).toBe(36);
      expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    });

    test('should generate unique UUIDs', () => {
      const uuid1 = generateTestUUID();
      const uuid2 = generateTestUUID();
      expect(uuid1).not.toBe(uuid2);
    });
  });

  describe('Database Connection', () => {
    test('should have working database connection', async () => {
      expect(testPool).toBeDefined();
      
      // Test basic query
      const result = await testPool.query('SELECT NOW() as current_time');
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].current_time).toBeInstanceOf(Date);
    });

    test('should have required tables', async () => {
      // Check if saved table exists
      const savedTableResult = await testPool.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_name = 'saved'
      `);
      expect(savedTableResult.rows).toHaveLength(1);

      // Check if saved_items table exists
      const savedItemsTableResult = await testPool.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_name = 'saved_items'
      `);
      expect(savedItemsTableResult.rows).toHaveLength(1);
    });
  });

  describe('Environment and Configuration', () => {
    test('should load environment variables', () => {
      expect(process.env.NODE_ENV).toBeDefined();
    });

    test('should have required dependencies available', () => {
      expect(() => require('express')).not.toThrow();
      expect(() => require('pg')).not.toThrow();
      expect(() => require('uuid')).not.toThrow();
      expect(() => require('supertest')).not.toThrow();
      expect(() => require('jest')).not.toThrow();
    });
  });

  describe('Basic API Structure', () => {
    test('should respond to undefined routes with 404', async () => {
      await request(app)
        .get('/nonexistent-route')
        .expect(404);
    });

    test('should handle malformed requests gracefully', async () => {
      const userId = generateTestUUID();
      
      // Test missing required field
      const response = await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({}) // Empty body, missing item_id
        .expect(400);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toBe('Valid item ID is required');
    });
  });
});

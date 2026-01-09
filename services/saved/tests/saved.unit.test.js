const request = require('supertest');
const { app, setPool, createPool } = require('../app');
const { 
  setupTestDatabase, 
  cleanupTestDatabase, 
  closeTestDatabase,
  testDbConfig,
  generateTestUUID 
} = require('./setup');

describe('Saved Items Unit Tests', () => {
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

  describe('Health Check', () => {
    test('GET /health should return status OK', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toEqual({
        status: 'OK',
        timestamp: expect.any(String)
      });
    });
  });

  describe('Add Item to Saved', () => {
    test('should add item to saved list successfully', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      const response = await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      expect(response.body).toEqual({
        message: 'Item added to saved list successfully',
        user_id: userId,
        item_id: itemId
      });

      // Verify item was added to database
      const savedList = await testPool.query(
        'SELECT * FROM saved WHERE user_id = $1',
        [userId]
      );
      expect(savedList.rowCount).toBe(1);

      const savedItem = await testPool.query(
        'SELECT * FROM saved_items WHERE saved_id = $1 AND item_id = $2',
        [savedList.rows[0].id, itemId]
      );
      expect(savedItem.rowCount).toBe(1);
    });

    test('should return 400 for invalid user ID format', async () => {
      const response = await request(app)
        .post('/api/saved/invalid-uuid/add')
        .send({ item_id: generateTestUUID() })
        .expect(400);

      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should return 400 for missing item_id', async () => {
      const userId = generateTestUUID();

      const response = await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({})
        .expect(400);

      expect(response.body.error).toBe('Valid item ID is required');
    });

    test('should return 400 for invalid item_id format', async () => {
      const userId = generateTestUUID();

      const response = await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: 'invalid-uuid' })
        .expect(400);

      expect(response.body.error).toBe('Valid item ID is required');
    });

    test('should return 409 when item already saved', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      // Add item first time
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      // Try to add same item again
      const response = await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(409);

      expect(response.body.error).toBe('Item already saved');
    });

    test('should create saved list automatically for new user', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      // Verify no saved list exists
      const beforeSaved = await testPool.query(
        'SELECT * FROM saved WHERE user_id = $1',
        [userId]
      );
      expect(beforeSaved.rowCount).toBe(0);

      // Add item
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      // Verify saved list was created
      const afterSaved = await testPool.query(
        'SELECT * FROM saved WHERE user_id = $1',
        [userId]
      );
      expect(afterSaved.rowCount).toBe(1);
    });
  });

  describe('Remove Item from Saved', () => {
    test('should remove item from saved list successfully', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      // Add item first
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      // Remove item
      const response = await request(app)
        .delete(`/api/saved/${userId}/remove/${itemId}`)
        .expect(200);

      expect(response.body).toEqual({
        message: 'Item removed from saved list successfully',
        user_id: userId,
        item_id: itemId
      });

      // Verify item was removed
      const savedList = await testPool.query(
        'SELECT * FROM saved WHERE user_id = $1',
        [userId]
      );
      const savedItem = await testPool.query(
        'SELECT * FROM saved_items WHERE saved_id = $1 AND item_id = $2',
        [savedList.rows[0].id, itemId]
      );
      expect(savedItem.rowCount).toBe(0);
    });

    test('should return 400 for invalid user ID format', async () => {
      const response = await request(app)
        .delete('/api/saved/invalid-uuid/remove/' + generateTestUUID())
        .expect(400);

      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should return 400 for invalid item ID format', async () => {
      const userId = generateTestUUID();

      const response = await request(app)
        .delete(`/api/saved/${userId}/remove/invalid-uuid`)
        .expect(400);

      expect(response.body.error).toBe('Invalid item ID format');
    });

    test('should return 404 when no saved list exists for user', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      const response = await request(app)
        .delete(`/api/saved/${userId}/remove/${itemId}`)
        .expect(404);

      expect(response.body.error).toBe('No saved list found for user');
    });

    test('should return 404 when item not found in saved list', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();
      const otherItemId = generateTestUUID();

      // Add one item
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      // Try to remove different item
      const response = await request(app)
        .delete(`/api/saved/${userId}/remove/${otherItemId}`)
        .expect(404);

      expect(response.body.error).toBe('Item not found in saved list');
    });
  });

  describe('Get and Remove Item', () => {
    test('should get and remove item successfully', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      // Add item first
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      // Get and remove item
      const response = await request(app)
        .post(`/api/saved/${userId}/get-and-remove/${itemId}`)
        .expect(200);

      expect(response.body).toEqual({
        message: 'Item retrieved and removed from saved list successfully',
        user_id: userId,
        item_id: itemId
      });

      // Verify item was removed
      const savedList = await testPool.query(
        'SELECT * FROM saved WHERE user_id = $1',
        [userId]
      );
      const savedItem = await testPool.query(
        'SELECT * FROM saved_items WHERE saved_id = $1 AND item_id = $2',
        [savedList.rows[0].id, itemId]
      );
      expect(savedItem.rowCount).toBe(0);
    });

    test('should return 400 for invalid user ID format', async () => {
      const response = await request(app)
        .post('/api/saved/invalid-uuid/get-and-remove/' + generateTestUUID())
        .expect(400);

      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should return 400 for invalid item ID format', async () => {
      const userId = generateTestUUID();

      const response = await request(app)
        .post(`/api/saved/${userId}/get-and-remove/invalid-uuid`)
        .expect(400);

      expect(response.body.error).toBe('Invalid item ID format');
    });

    test('should return 404 when no saved list exists for user', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      const response = await request(app)
        .post(`/api/saved/${userId}/get-and-remove/${itemId}`)
        .expect(404);

      expect(response.body.error).toBe('No saved list found for user');
    });

    test('should return 404 when item not found in saved list', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();
      const otherItemId = generateTestUUID();

      // Add one item
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      // Try to get and remove different item
      const response = await request(app)
        .post(`/api/saved/${userId}/get-and-remove/${otherItemId}`)
        .expect(404);

      expect(response.body.error).toBe('Item not found in saved list');
    });
  });

  describe('Get All Saved Items', () => {
    test('should return empty list when no items saved', async () => {
      const userId = generateTestUUID();

      const response = await request(app)
        .get(`/api/saved/${userId}`)
        .expect(200);

      expect(response.body).toEqual({
        saved_items: [],
        pagination: {
          currentPage: 1,
          totalPages: 0,
          totalItems: 0,
          hasNextPage: false,
          hasPrevPage: false
        }
      });
    });

    test('should return saved items with pagination', async () => {
      const userId = generateTestUUID();
      const itemIds = [generateTestUUID(), generateTestUUID(), generateTestUUID()];

      // Add multiple items
      for (const itemId of itemIds) {
        await request(app)
          .post(`/api/saved/${userId}/add`)
          .send({ item_id: itemId })
          .expect(201);
      }

      const response = await request(app)
        .get(`/api/saved/${userId}`)
        .expect(200);

      expect(response.body.saved_items).toHaveLength(3);
      expect(response.body.pagination).toEqual({
        currentPage: 1,
        totalPages: 1,
        totalItems: 3,
        hasNextPage: false,
        hasPrevPage: false
      });

      // Verify all items are present
      const returnedItemIds = response.body.saved_items.map(item => item.item_id);
      for (const itemId of itemIds) {
        expect(returnedItemIds).toContain(itemId);
      }
    });

    test('should handle pagination correctly', async () => {
      const userId = generateTestUUID();
      const itemIds = [];
      
      // Add 25 items
      for (let i = 0; i < 25; i++) {
        itemIds.push(generateTestUUID());
      }

      for (const itemId of itemIds) {
        await request(app)
          .post(`/api/saved/${userId}/add`)
          .send({ item_id: itemId })
          .expect(201);
      }

      // Test first page
      const page1Response = await request(app)
        .get(`/api/saved/${userId}?page=1&limit=10`)
        .expect(200);

      expect(page1Response.body.saved_items).toHaveLength(10);
      expect(page1Response.body.pagination).toEqual({
        currentPage: 1,
        totalPages: 3,
        totalItems: 25,
        hasNextPage: true,
        hasPrevPage: false
      });

      // Test second page
      const page2Response = await request(app)
        .get(`/api/saved/${userId}?page=2&limit=10`)
        .expect(200);

      expect(page2Response.body.saved_items).toHaveLength(10);
      expect(page2Response.body.pagination).toEqual({
        currentPage: 2,
        totalPages: 3,
        totalItems: 25,
        hasNextPage: true,
        hasPrevPage: true
      });
    });

    test('should return 400 for invalid user ID format', async () => {
      const response = await request(app)
        .get('/api/saved/invalid-uuid')
        .expect(400);

      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should return 400 for limit exceeding 100', async () => {
      const userId = generateTestUUID();

      const response = await request(app)
        .get(`/api/saved/${userId}?limit=101`)
        .expect(400);

      expect(response.body.error).toBe('Limit cannot exceed 100 items');
    });
  });

  describe('Check if Item is Saved', () => {
    test('should return true when item is saved', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      // Add item first
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      // Check if item is saved
      const response = await request(app)
        .get(`/api/saved/${userId}/check/${itemId}`)
        .expect(200);

      expect(response.body).toEqual({
        is_saved: true,
        user_id: userId,
        item_id: itemId
      });
    });

    test('should return false when item is not saved', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      const response = await request(app)
        .get(`/api/saved/${userId}/check/${itemId}`)
        .expect(200);

      expect(response.body).toEqual({
        is_saved: false,
        user_id: userId,
        item_id: itemId
      });
    });

    test('should return 400 for invalid user ID format', async () => {
      const response = await request(app)
        .get('/api/saved/invalid-uuid/check/' + generateTestUUID())
        .expect(400);

      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should return 400 for invalid item ID format', async () => {
      const userId = generateTestUUID();

      const response = await request(app)
        .get(`/api/saved/${userId}/check/invalid-uuid`)
        .expect(400);

      expect(response.body.error).toBe('Invalid item ID format');
    });
  });
});

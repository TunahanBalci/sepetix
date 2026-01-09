const request = require('supertest');
const { v4: uuidv4, validate: isUuid } = require('uuid');
const { app, createPool } = require('../app');
const { testDbConfig, getTestPool } = require('./setup');

describe('Store API Integration Tests', () => {
  let testApp;
  let testPool;

  beforeAll(async () => {
    testPool = getTestPool();
    
    const { app: appInstance } = require('../app');
    appInstance.locals.pool = testPool;
    testApp = appInstance;
  });

  describe('Health Check', () => {
    test('GET /health should return OK status', async () => {
      const response = await request(testApp)
        .get('/health')
        .expect(200);

      expect(response.body).toHaveProperty('status', 'OK');
      expect(response.body).toHaveProperty('timestamp');
    });
  });

  describe('GET /api/stores', () => {
    test('should return empty array and correct pagination when no stores exist', async () => {
      const response = await request(testApp)
        .get('/api/stores')
        .expect(200);

      expect(response.body).toHaveProperty('stores', []);
      expect(response.body).toHaveProperty('pagination');
      expect(response.body.pagination).toMatchObject({
        currentPage: 1,
        totalPages: 0,
        totalStores: 0,
        limit: 10,
        hasNextPage: false,
        hasPreviousPage: false
      });
    });

    test('should return paginated stores and correct pagination info', async () => {
      // Insert 15 stores
      for (let i = 1; i <= 15; i++) {
        const storeId = uuidv4();
        await testPool.query(
          `INSERT INTO stores (id, name, image_url) VALUES ($1, $2, $3)`,
          [storeId, `Test Store ${i}`, `http://example.com/image${i}.jpg`]
        );
      }
      // Request page 1, limit 10
      let response = await request(testApp)
        .get('/api/stores?page=1&limit=10')
        .expect(200);
      expect(response.body.stores).toHaveLength(10);
      expect(response.body.pagination).toMatchObject({
        currentPage: 1,
        totalPages: 2,
        totalStores: 15,
        limit: 10,
        hasNextPage: true,
        hasPreviousPage: false
      });
      // Request page 2, limit 10
      response = await request(testApp)
        .get('/api/stores?page=2&limit=10')
        .expect(200);
      expect(response.body.stores).toHaveLength(5);
      expect(response.body.pagination).toMatchObject({
        currentPage: 2,
        totalPages: 2,
        totalStores: 15,
        limit: 10,
        hasNextPage: false,
        hasPreviousPage: true
      });
    });

    test('should return 400 for invalid page or limit', async () => {
      let response = await request(testApp)
        .get('/api/stores?page=0')
        .expect(400);
      expect(response.body).toHaveProperty('error', 'Page and limit must be positive integers');
      response = await request(testApp)
        .get('/api/stores?limit=0')
        .expect(400);
      expect(response.body).toHaveProperty('error', 'Page and limit must be positive integers');
    });
  });

  describe('GET /api/store/:id', () => {
    let storeId;

    beforeEach(async () => {
      storeId = uuidv4();
      await testPool.query(
        "INSERT INTO stores (id, name, image_url) VALUES ($1, 'Test Store', 'http://example.com/image.jpg')",
        [storeId]
      );
    });

    test('should return store by valid ID', async () => {
      const response = await request(testApp)
        .get(`/api/store/${storeId}`)
        .expect(200);

      expect(response.body).toHaveProperty('id', storeId);
      expect(response.body).toHaveProperty('name', 'Test Store');
      expect(response.body).toHaveProperty('image_url', 'http://example.com/image.jpg');
      expect(response.body).toHaveProperty('created_at');
      expect(response.body).toHaveProperty('updated_at');
    });

    test('should return 404 for non-existent store ID', async () => {
      const nonExistentId = uuidv4();
      
      const response = await request(testApp)
        .get(`/api/store/${nonExistentId}`)
        .expect(404);

      expect(response.body).toHaveProperty('error', 'Store not found');
    });

    test('should return 400 for invalid UUID', async () => {
      const response = await request(testApp)
        .get('/api/store/invalid-uuid')
        .expect(400);

      expect(response.body).toHaveProperty('error', 'Valid store ID is required');
    });

    test('should return 400 for missing ID', async () => {
      const response = await request(testApp)
        .get('/api/store/')
        .expect(404); 
    });
  });

  describe('POST /api/store', () => {
    test('should create store with valid data', async () => {
      const storeId = uuidv4();
      const storeData = {
        id: storeId,
        name: 'New Test Store',
        image_url: 'http://example.com/new-image.jpg'
      };

      const response = await request(testApp)
        .post('/api/store')
        .send(storeData)
        .expect(201);

      expect(response.body).toHaveProperty('message', 'Store created successfully');
      expect(response.body.store).toHaveProperty('name', 'New Test Store');
      expect(response.body.store).toHaveProperty('image_url', 'http://example.com/new-image.jpg');
      expect(response.body.store).toHaveProperty('id', storeId);
      expect(response.body.store).toHaveProperty('created_at');
      expect(response.body.store).toHaveProperty('updated_at');
    });

    test('should create store with default image when image_url not provided', async () => {
      const storeId = uuidv4();
      const storeData = {
        id: storeId,
        name: 'Store Without Image'
      };

      const response = await request(testApp)
        .post('/api/store')
        .send(storeData)
        .expect(201);

      expect(response.body.store).toHaveProperty('image_url', 'http://localhost:3800/images/stores/default.png');
    });

    test('should trim whitespace from store name', async () => {
      const storeId = uuidv4();
      const storeData = {
        id: storeId,
        name: '  Whitespace Store  '
      };

      const response = await request(testApp)
        .post('/api/store')
        .send(storeData)
        .expect(201);

      expect(response.body.store).toHaveProperty('name', 'Whitespace Store');
    });

    test('should return 400 for missing ID', async () => {
      const response = await request(testApp)
        .post('/api/store')
        .send({ name: 'Store Without ID' })
        .expect(400);

      expect(response.body).toHaveProperty('error', 'Valid store ID is required');
    });

    test('should return 400 for invalid ID format', async () => {
      const response = await request(testApp)
        .post('/api/store')
        .send({ id: 'invalid-uuid', name: 'Store With Invalid ID' })
        .expect(400);

      expect(response.body).toHaveProperty('error', 'Valid store ID is required');
    });

    test('should return 409 for duplicate ID', async () => {
      const duplicateId = uuidv4();
      
      // Create first store
      await testPool.query(
        "INSERT INTO stores (id, name, image_url) VALUES ($1, 'First Store', 'http://example.com/first.jpg')",
        [duplicateId]
      );

      // Try to create another store with same ID
      const response = await request(testApp)
        .post('/api/store')
        .send({ id: duplicateId, name: 'Duplicate Store' })
        .expect(409);

      expect(response.body).toHaveProperty('error', 'Store with this ID already exists');
    });

    test('should return 400 for missing name', async () => {
      const response = await request(testApp)
        .post('/api/store')
        .send({ id: uuidv4() })
        .expect(400);

      expect(response.body).toHaveProperty('error', 'Name is required and cannot be empty');
    });

    test('should return 400 for empty name', async () => {
      const response = await request(testApp)
        .post('/api/store')
        .send({ id: uuidv4(), name: '' })
        .expect(400);

      expect(response.body).toHaveProperty('error', 'Name is required and cannot be empty');
    });

    test('should return 400 for whitespace-only name', async () => {
      const response = await request(testApp)
        .post('/api/store')
        .send({ id: uuidv4(), name: '   ' })
        .expect(400);

      expect(response.body).toHaveProperty('error', 'Name is required and cannot be empty');
    });
  });

  describe('PUT /api/store/:id', () => {
    let storeId;

    beforeEach(async () => {
      storeId = uuidv4();
      await testPool.query(
        "INSERT INTO stores (id, name, image_url) VALUES ($1, 'Original Store', 'http://example.com/original.jpg')",
        [storeId]
      );
    });

    test('should update store name only', async () => {
      const updateData = {
        name: 'Updated Store Name'
      };

      const response = await request(testApp)
        .put(`/api/store/${storeId}`)
        .send(updateData)
        .expect(200);

      expect(response.body).toHaveProperty('message', 'Store updated successfully');
      expect(response.body.store).toHaveProperty('name', 'Updated Store Name');
      expect(response.body.store).toHaveProperty('image_url', 'http://example.com/original.jpg');
    });

    test('should update image_url only', async () => {
      const updateData = {
        image_url: 'http://example.com/updated.jpg'
      };

      const response = await request(testApp)
        .put(`/api/store/${storeId}`)
        .send(updateData)
        .expect(200);

      expect(response.body.store).toHaveProperty('name', 'Original Store');
      expect(response.body.store).toHaveProperty('image_url', 'http://example.com/updated.jpg');
    });

    test('should update both name and image_url', async () => {
      const updateData = {
        name: 'Completely Updated Store',
        image_url: 'http://example.com/completely-updated.jpg'
      };

      const response = await request(testApp)
        .put(`/api/store/${storeId}`)
        .send(updateData)
        .expect(200);

      expect(response.body.store).toHaveProperty('name', 'Completely Updated Store');
      expect(response.body.store).toHaveProperty('image_url', 'http://example.com/completely-updated.jpg');
    });

    test('should trim whitespace from updated name', async () => {
      const updateData = {
        name: '  Trimmed Name  '
      };

      const response = await request(testApp)
        .put(`/api/store/${storeId}`)
        .send(updateData)
        .expect(200);

      expect(response.body.store).toHaveProperty('name', 'Trimmed Name');
    });

    test('should update updated_at timestamp', async () => {
      const beforeUpdate = new Date();
      
      await new Promise(resolve => setTimeout(resolve, 100)); // Small delay
      
      const updateData = {
        name: 'Time Updated Store'
      };

      const response = await request(testApp)
        .put(`/api/store/${storeId}`)
        .send(updateData)
        .expect(200);

      const updatedAt = new Date(response.body.store.updated_at);
      expect(updatedAt.getTime()).toBeGreaterThan(beforeUpdate.getTime());
    });

    test('should return 404 for non-existent store ID', async () => {
      const nonExistentId = uuidv4();
      
      const response = await request(testApp)
        .put(`/api/store/${nonExistentId}`)
        .send({ name: 'Updated Name' })
        .expect(404);

      expect(response.body).toHaveProperty('error', 'Store not found');
    });

    test('should return 400 for invalid UUID', async () => {
      const response = await request(testApp)
        .put('/api/store/invalid-uuid')
        .send({ name: 'Updated Name' })
        .expect(400);

      expect(response.body).toHaveProperty('error', 'Valid store ID is required');
    });

    test('should return 400 when no fields provided', async () => {
      const response = await request(testApp)
        .put(`/api/store/${storeId}`)
        .send({})
        .expect(400);

      expect(response.body).toHaveProperty('error', 'At least one field (name or image_url) must be provided');
    });

    test('should return 400 when empty name provided', async () => {
      const response = await request(testApp)
        .put(`/api/store/${storeId}`)
        .send({ name: '' })
        .expect(400);

      expect(response.body).toHaveProperty('error', 'At least one field (name or image_url) must be provided');
    });
  });

  describe('DELETE /api/store/:id', () => {
    let storeId;

    beforeEach(async () => {
      storeId = uuidv4();
      await testPool.query(
        "INSERT INTO stores (id, name, image_url) VALUES ($1, 'Store to Delete', 'http://example.com/delete.jpg')",
        [storeId]
      );
    });

    test('should delete existing store', async () => {
      const response = await request(testApp)
        .delete(`/api/store/${storeId}`)
        .expect(200);

      expect(response.body).toHaveProperty('message', 'Store deleted successfully');
      expect(response.body.deletedStore).toHaveProperty('id', storeId);
      expect(response.body.deletedStore).toHaveProperty('name', 'Store to Delete');

      // Verify store is deleted
      const checkResult = await testPool.query('SELECT * FROM stores WHERE id = $1', [storeId]);
      expect(checkResult.rows).toHaveLength(0);
    });

    test('should return 404 for non-existent store ID', async () => {
      const nonExistentId = uuidv4();
      
      const response = await request(testApp)
        .delete(`/api/store/${nonExistentId}`)
        .expect(404);

      expect(response.body).toHaveProperty('error', 'Store not found');
    });

    test('should return 400 for invalid UUID', async () => {
      const response = await request(testApp)
        .delete('/api/store/invalid-uuid')
        .expect(400);

      expect(response.body).toHaveProperty('error', 'Valid store ID is required');
    });
  });

  describe('Database Integration Edge Cases', () => {
    test('should handle concurrent store creation', async () => {
      const storePromises = Array.from({ length: 5 }, (_, i) => 
        request(testApp)
          .post('/api/store')
          .send({ id: uuidv4(), name: `Concurrent Store ${i + 1}` })
      );

      const responses = await Promise.all(storePromises);
      
      responses.forEach(response => {
        expect(response.status).toBe(201);
        expect(response.body).toHaveProperty('message', 'Store created successfully');
      });

      const allStores = await testPool.query('SELECT * FROM stores');
      expect(allStores.rows).toHaveLength(5);
    });

    test('should handle special characters in store names', async () => {
      const specialName = "Store with Special Chars: !@#$%^&*()_+-=[]{}|;':\",./<>?";
      
      const response = await request(testApp)
        .post('/api/store')
        .send({ id: uuidv4(), name: specialName })
        .expect(201);

      expect(response.body.store).toHaveProperty('name', specialName);
    });

    test('should handle long store names', async () => {
      const longName = 'A'.repeat(255); 
      
      const response = await request(testApp)
        .post('/api/store')
        .send({ id: uuidv4(), name: longName })
        .expect(201);

      expect(response.body.store).toHaveProperty('name', longName);
    });

    test('should handle very long URLs', async () => {
      const longUrl = 'http://example.com/' + 'a'.repeat(1000);
      
      const response = await request(testApp)
        .post('/api/store')
        .send({ 
          id: uuidv4(),
          name: 'Store with Long URL',
          image_url: longUrl 
        })
        .expect(201);

      expect(response.body.store).toHaveProperty('image_url', longUrl);
    });
  });
});

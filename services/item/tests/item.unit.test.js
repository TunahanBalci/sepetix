const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { getTestPool } = require('./setup');

describe('Item Unit Tests', () => {
  let testPool;
  let sampleStoreId;
  let sampleItemId;
  let sampleImageId;

  beforeEach(async () => {
    testPool = getTestPool();
    setPool(testPool);
    
    sampleStoreId = uuidv4();
    
    const imageResult = await testPool.query(
      'INSERT INTO item_images (item_id, image_url) VALUES ($1, $2) RETURNING id',
      [null, 'https://example.com/test-image.jpg']
    );
    sampleImageId = imageResult.rows[0].id;
    
    const itemResult = await testPool.query(
      'INSERT INTO items (store_id, title, description, main_image_id, stock) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [sampleStoreId, 'Test Item', 'Test Description', sampleImageId, 10]
    );
    sampleItemId = itemResult.rows[0].id;
    
    await testPool.query(
      'UPDATE item_images SET item_id = $1 WHERE id = $2',
      [sampleItemId, sampleImageId]
    );
  });

  describe('GET /api/stores/:storeId/items', () => {
    it('should get all items from a store with pagination', async () => {
      const response = await request(app)
        .get(`/api/stores/${sampleStoreId}/items`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(response.body).toHaveProperty('pagination');
      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0]).toHaveProperty('id', sampleItemId);
      expect(response.body.items[0]).toHaveProperty('store_id', sampleStoreId);
      expect(response.body.items[0]).toHaveProperty('title', 'Test Item');
      expect(response.body.items[0]).toHaveProperty('main_image');
    });

    it('should handle pagination correctly', async () => {
      for (let i = 0; i < 5; i++) {
        const imageResult = await testPool.query(
          'INSERT INTO item_images (item_id, image_url) VALUES ($1, $2) RETURNING id',
          [null, `https://example.com/image-${i}.jpg`]
        );
        
        const itemResult = await testPool.query(
          'INSERT INTO items (store_id, title, description, main_image_id, stock) VALUES ($1, $2, $3, $4, $5) RETURNING id',
          [sampleStoreId, `Item ${i}`, `Description ${i}`, imageResult.rows[0].id, 5]
        );
        
        await testPool.query(
          'UPDATE item_images SET item_id = $1 WHERE id = $2',
          [itemResult.rows[0].id, imageResult.rows[0].id]
        );
      }

      const response = await request(app)
        .get(`/api/stores/${sampleStoreId}/items?page=1&limit=3`)
        .expect(200);

      expect(response.body.items).toHaveLength(3);
      expect(response.body.pagination.currentPage).toBe(1);
      expect(response.body.pagination.totalItems).toBe(6);
      expect(response.body.pagination.hasNextPage).toBe(true);
    });

    it('should return 400 for invalid store ID', async () => {
      const response = await request(app)
        .get('/api/stores/invalid-uuid/items')
        .expect(400);

      expect(response.body.error).toBe('Invalid store ID format');
    });

    it('should limit to maximum 100 items per request', async () => {
      const response = await request(app)
        .get(`/api/stores/${sampleStoreId}/items?limit=150`)
        .expect(400);

      expect(response.body.error).toBe('Limit cannot exceed 100 items');
    });
  });

  describe('GET /api/items', () => {
    beforeEach(async () => {
      const items = [
        { title: 'Apple Item', description: 'Fresh apple' },
        { title: 'Banana Item', description: 'Yellow banana' },
        { title: 'Cherry Item', description: 'Red cherry' }
      ];

      for (const item of items) {
        const imageResult = await testPool.query(
          'INSERT INTO item_images (item_id, image_url) VALUES ($1, $2) RETURNING id',
          [null, 'https://example.com/test.jpg']
        );
        
        const itemResult = await testPool.query(
          'INSERT INTO items (store_id, title, description, main_image_id, stock) VALUES ($1, $2, $3, $4, $5) RETURNING id',
          [sampleStoreId, item.title, item.description, imageResult.rows[0].id, 5]
        );
        
        await testPool.query(
          'UPDATE item_images SET item_id = $1 WHERE id = $2',
          [itemResult.rows[0].id, imageResult.rows[0].id]
        );
      }
    });

    it('should list items with default sorting (newest)', async () => {
      const response = await request(app)
        .get('/api/items')
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(response.body.items.length).toBeGreaterThan(0);
      expect(response.body.items[0]).toHaveProperty('id');
      expect(response.body.items[0]).toHaveProperty('title');
      expect(response.body.items[0]).toHaveProperty('main_image');
    });

    it('should sort items alphabetically', async () => {
      const response = await request(app)
        .get('/api/items?sort=alphabetical')
        .expect(200);

      const titles = response.body.items.map(item => item.title);
      expect(titles[0]).toBe('Apple Item');
      expect(titles[1]).toBe('Banana Item');
      expect(titles[2]).toBe('Cherry Item');
    });

    it('should filter by search term', async () => {
      const response = await request(app)
        .get('/api/items?search=apple')
        .expect(200);

      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0].title).toBe('Apple Item');
    });

    it('should filter by store_id', async () => {
      const anotherStoreId = uuidv4();
      
      const imageResult = await testPool.query(
        'INSERT INTO item_images (item_id, image_url) VALUES ($1, $2) RETURNING id',
        [null, 'https://example.com/other.jpg']
      );
      
      const itemResult = await testPool.query(
        'INSERT INTO items (store_id, title, description, main_image_id, stock) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [anotherStoreId, 'Other Store Item', 'Different store', imageResult.rows[0].id, 3]
      );
      
      await testPool.query(
        'UPDATE item_images SET item_id = $1 WHERE id = $2',
        [itemResult.rows[0].id, imageResult.rows[0].id]
      );

      const response = await request(app)
        .get(`/api/items?store_id=${anotherStoreId}`)
        .expect(200);

      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0].title).toBe('Other Store Item');
    });

    it('should return 400 for invalid store_id format', async () => {
      const response = await request(app)
        .get('/api/items?store_id=invalid-uuid')
        .expect(400);

      expect(response.body.error).toBe('Invalid store ID format');
    });
  });

  describe('GET /api/items/:id', () => {
    it('should get individual item with all attributes', async () => {
      const response = await request(app)
        .get(`/api/items/${sampleItemId}`)
        .expect(200);

      expect(response.body).toHaveProperty('item');
      expect(response.body.item).toHaveProperty('id', sampleItemId);
      expect(response.body.item).toHaveProperty('title', 'Test Item');
      expect(response.body.item).toHaveProperty('description', 'Test Description');
      expect(response.body.item).toHaveProperty('stock', 10);
      expect(response.body.item).toHaveProperty('images');
      expect(response.body.item.images).toHaveLength(1);
    });

    it('should return 404 for non-existent item', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .get(`/api/items/${nonExistentId}`)
        .expect(404);

      expect(response.body.error).toBe('Item not found');
    });

    it('should return 400 for invalid item ID format', async () => {
      const response = await request(app)
        .get('/api/items/invalid-uuid')
        .expect(400);

      expect(response.body.error).toBe('Invalid item ID format');
    });
  });

  describe('POST /api/items/create', () => {
    it('should create a new item successfully', async () => {
      const newItem = {
        store_id: sampleStoreId,
        title: 'New Test Item',
        description: 'New test description',
        main_image_url: 'https://example.com/new-image.jpg',
        stock: 5
      };

      const response = await request(app)
        .post('/api/items/create')
        .send(newItem)
        .expect(201);

      expect(response.body).toHaveProperty('message', 'Item created successfully');
      expect(response.body).toHaveProperty('item');
      expect(response.body.item).toHaveProperty('title', newItem.title);
      expect(response.body.item).toHaveProperty('stock', newItem.stock);
    });

    it('should create item with additional images', async () => {
      const newItem = {
        store_id: sampleStoreId,
        title: 'Item with Multiple Images',
        description: 'Test description',
        main_image_url: 'https://example.com/main.jpg',
        additional_images: [
          'https://example.com/img1.jpg',
          'https://example.com/img2.jpg'
        ],
        stock: 3
      };

      const response = await request(app)
        .post('/api/items/create')
        .send(newItem)
        .expect(201);

      expect(response.body.message).toBe('Item created successfully');
      
      const imagesResult = await testPool.query(
        'SELECT COUNT(*) FROM item_images WHERE item_id = $1',
        [response.body.item.id]
      );
      expect(parseInt(imagesResult.rows[0].count)).toBe(3); // main + 2 additional
    });

    it('should return 400 for missing required fields', async () => {
      const response = await request(app)
        .post('/api/items/create')
        .send({})
        .expect(400);

      expect(response.body.error).toBe('Store ID is required');
    });

    it('should return 400 for invalid store ID format', async () => {
      const response = await request(app)
        .post('/api/items/create')
        .send({
          store_id: 'invalid-uuid',
          title: 'Test',
          description: 'Test',
          main_image_url: 'https://example.com/test.jpg'
        })
        .expect(400);

      expect(response.body.error).toBe('Invalid store ID format');
    });
  });

  describe('POST /api/items/:id/update', () => {
    it('should update item successfully', async () => {
      const updateData = {
        title: 'Updated Title',
        description: 'Updated Description',
        stock: 15
      };

      const response = await request(app)
        .post(`/api/items/${sampleItemId}/update`)
        .send(updateData)
        .expect(200);

      expect(response.body.message).toBe('Item updated successfully');
      expect(response.body.item.title).toBe(updateData.title);
      expect(response.body.item.stock).toBe(updateData.stock);
    });

    it('should update main image URL', async () => {
      const updateData = {
        main_image_url: 'https://example.com/updated-image.jpg'
      };

      const response = await request(app)
        .post(`/api/items/${sampleItemId}/update`)
        .send(updateData)
        .expect(200);

      expect(response.body.message).toBe('Item updated successfully');
      
      const imageResult = await testPool.query(
        'SELECT image_url FROM item_images WHERE id = $1',
        [sampleImageId]
      );
      expect(imageResult.rows[0].image_url).toBe(updateData.main_image_url);
    });

    it('should return 404 for non-existent item', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .post(`/api/items/${nonExistentId}/update`)
        .send({ title: 'Updated' })
        .expect(404);

      expect(response.body.error).toBe('Item not found');
    });

    it('should return 400 for invalid item ID', async () => {
      const response = await request(app)
        .post('/api/items/invalid-uuid/update')
        .send({ title: 'Updated' })
        .expect(400);

      expect(response.body.error).toBe('Invalid item ID format');
    });

    it('should return 400 when no fields provided', async () => {
      const response = await request(app)
        .post(`/api/items/${sampleItemId}/update`)
        .send({})
        .expect(400);

      expect(response.body.error).toBe('At least one field must be provided for update');
    });
  });

  describe('POST /api/items/:id/delete', () => {
    it('should delete item successfully', async () => {
      const response = await request(app)
        .post(`/api/items/${sampleItemId}/delete`)
        .expect(200);

      expect(response.body.message).toBe('Item deleted successfully');
      
      const itemCheck = await testPool.query(
        'SELECT 1 FROM items WHERE id = $1',
        [sampleItemId]
      );
      expect(itemCheck.rowCount).toBe(0);
      
      const imageCheck = await testPool.query(
        'SELECT 1 FROM item_images WHERE item_id = $1',
        [sampleItemId]
      );
      expect(imageCheck.rowCount).toBe(0);
    });

    it('should return 404 for non-existent item', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .post(`/api/items/${nonExistentId}/delete`)
        .expect(404);

      expect(response.body.error).toBe('Item not found');
    });

    it('should return 400 for invalid item ID', async () => {
      const response = await request(app)
        .post('/api/items/invalid-uuid/delete')
        .expect(400);

      expect(response.body.error).toBe('Invalid item ID format');
    });
  });

  describe('POST /api/items/:id/reduce-stock', () => {
    it('should reduce stock successfully', async () => {
      const response = await request(app)
        .post(`/api/items/${sampleItemId}/reduce-stock`)
        .send({ amount: 3 })
        .expect(200);

      expect(response.body.message).toBe('Stock reduced successfully');
      expect(response.body.item.new_stock).toBe(7);
      expect(response.body.item.reduced_amount).toBe(3);
    });

    it('should return 400 for insufficient stock', async () => {
      const response = await request(app)
        .post(`/api/items/${sampleItemId}/reduce-stock`)
        .send({ amount: 15 })
        .expect(400);

      expect(response.body.error).toBe('Insufficient stock');
    });

    it('should return 400 for invalid amount', async () => {
      const response = await request(app)
        .post(`/api/items/${sampleItemId}/reduce-stock`)
        .send({ amount: -1 })
        .expect(400);

      expect(response.body.error).toBe('Amount must be a positive number');
    });

    it('should return 404 for non-existent item', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .post(`/api/items/${nonExistentId}/reduce-stock`)
        .send({ amount: 1 })
        .expect(404);

      expect(response.body.error).toBe('Item not found');
    });

    it('should not update updated_at timestamp', async () => {
      const initialResult = await testPool.query(
        'SELECT updated_at FROM items WHERE id = $1',
        [sampleItemId]
      );
      const initialTimestamp = initialResult.rows[0].updated_at;

      await new Promise(resolve => setTimeout(resolve, 100));
      
      await request(app)
        .post(`/api/items/${sampleItemId}/reduce-stock`)
        .send({ amount: 1 })
        .expect(200);

      const finalResult = await testPool.query(
        'SELECT updated_at FROM items WHERE id = $1',
        [sampleItemId]
      );
      const finalTimestamp = finalResult.rows[0].updated_at;

      expect(finalTimestamp).toEqual(initialTimestamp);
    });
  });
});

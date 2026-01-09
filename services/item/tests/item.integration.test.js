const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { getTestPool } = require('./setup');

describe('Item Integration Tests', () => {
  let testPool;
  let storeIds = [];
  let itemIds = [];

  beforeEach(async () => {
    testPool = getTestPool();
    setPool(testPool);
    
    storeIds = [uuidv4(), uuidv4(), uuidv4()];
    itemIds = [];

    const itemsData = [
      { store: 0, title: 'Premium Laptop', description: 'High-end gaming laptop', stock: 5, price: 1999 },
      { store: 0, title: 'Wireless Mouse', description: 'Ergonomic wireless mouse', stock: 20, price: 29 },
      { store: 1, title: 'Coffee Machine', description: 'Automatic espresso machine', stock: 3, price: 299 },
      { store: 1, title: 'Coffee Beans', description: 'Premium roasted coffee beans', stock: 50, price: 15 },
      { store: 2, title: 'Running Shoes', description: 'Professional running shoes', stock: 10, price: 129 },
      { store: 2, title: 'Yoga Mat', description: 'Non-slip yoga mat', stock: 25, price: 39 }
    ];

    for (const item of itemsData) {
      const imageResult = await testPool.query(
        'INSERT INTO item_images (item_id, image_url) VALUES ($1, $2) RETURNING id',
        [null, `https://cdn.example.com/${item.title.toLowerCase().replace(' ', '-')}.jpg`]
      );
      
      const itemResult = await testPool.query(
        'INSERT INTO items (store_id, title, description, main_image_id, stock) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [storeIds[item.store], item.title, item.description, imageResult.rows[0].id, item.stock]
      );
      
      itemIds.push(itemResult.rows[0].id);
      
      await testPool.query(
        'UPDATE item_images SET item_id = $1 WHERE id = $2',
        [itemResult.rows[0].id, imageResult.rows[0].id]
      );

      if (item.title.includes('Laptop') || item.title.includes('Shoes')) {
        const additionalImages = [
          `https://cdn.example.com/${item.title.toLowerCase().replace(' ', '-')}-side.jpg`,
          `https://cdn.example.com/${item.title.toLowerCase().replace(' ', '-')}-back.jpg`
        ];
        
        for (const imageUrl of additionalImages) {
          await testPool.query(
            'INSERT INTO item_images (item_id, image_url) VALUES ($1, $2)',
            [itemResult.rows[0].id, imageUrl]
          );
        }
      }
    }
  });

  describe('Complete Item Lifecycle', () => {
    it('should handle complete item lifecycle: create, read, update, purchase, delete', async () => {
      const storeId = storeIds[0];
      
      const newItem = {
        store_id: storeId,
        title: 'Test Product',
        description: 'Test product for lifecycle',
        main_image_url: 'https://example.com/test-product.jpg',
        additional_images: [
          'https://example.com/test-product-2.jpg',
          'https://example.com/test-product-3.jpg'
        ],
        stock: 10
      };

      const createResponse = await request(app)
        .post('/api/items/create')
        .send(newItem)
        .expect(201);

      const createdItemId = createResponse.body.item.id;
      expect(createResponse.body.item.title).toBe(newItem.title);

      const readResponse = await request(app)
        .get(`/api/items/${createdItemId}`)
        .expect(200);

      expect(readResponse.body.item.title).toBe(newItem.title);
      expect(readResponse.body.item.images).toHaveLength(3);

      const updateData = {
        title: 'Updated Test Product',
        description: 'Updated description',
        stock: 15
      };

      const updateResponse = await request(app)
        .post(`/api/items/${createdItemId}/update`)
        .send(updateData)
        .expect(200);

      expect(updateResponse.body.item.title).toBe(updateData.title);
      expect(updateResponse.body.item.stock).toBe(updateData.stock);

      const purchaseResponse = await request(app)
        .post(`/api/items/${createdItemId}/reduce-stock`)
        .send({ amount: 3 })
        .expect(200);

      expect(purchaseResponse.body.item.new_stock).toBe(12);

      const verifyResponse = await request(app)
        .get(`/api/items/${createdItemId}`)
        .expect(200);

      expect(verifyResponse.body.item.stock).toBe(12);

      const deleteResponse = await request(app)
        .post(`/api/items/${createdItemId}/delete`)
        .expect(200);

      expect(deleteResponse.body.message).toBe('Item deleted successfully');

      await request(app)
        .get(`/api/items/${createdItemId}`)
        .expect(404);
    });
  });

  describe('Multi-Store Scenarios', () => {
    it('should correctly filter items by store', async () => {
      const store1Response = await request(app)
        .get(`/api/stores/${storeIds[0]}/items`)
        .expect(200);

      expect(store1Response.body.items).toHaveLength(2);
      expect(store1Response.body.items.some(item => item.title.includes('Laptop'))).toBe(true);
      expect(store1Response.body.items.some(item => item.title.includes('Mouse'))).toBe(true);

      const store2Response = await request(app)
        .get(`/api/stores/${storeIds[1]}/items`)
        .expect(200);

      expect(store2Response.body.items).toHaveLength(2);
      expect(store2Response.body.items.some(item => item.title.includes('Coffee'))).toBe(true);

      const store3Response = await request(app)
        .get(`/api/stores/${storeIds[2]}/items`)
        .expect(200);

      expect(store3Response.body.items).toHaveLength(2);
      expect(store3Response.body.items.some(item => item.title.includes('Shoes'))).toBe(true);
      expect(store3Response.body.items.some(item => item.title.includes('Yoga'))).toBe(true);
    });

    it('should handle cross-store search correctly', async () => {
      const coffeeResponse = await request(app)
        .get('/api/items?search=coffee')
        .expect(200);

      expect(coffeeResponse.body.items).toHaveLength(2);
      coffeeResponse.body.items.forEach(item => {
        expect(item.title.toLowerCase()).toContain('coffee');
      });

      const sportsResponse = await request(app)
        .get(`/api/items?store_id=${storeIds[2]}&search=running`)
        .expect(200);

      expect(sportsResponse.body.items).toHaveLength(1);
      expect(sportsResponse.body.items[0].title).toBe('Running Shoes');
    });
  });

  describe('Pagination and Performance', () => {
    beforeEach(async () => {
      const storeId = storeIds[0];
      
      for (let i = 0; i < 25; i++) {
        const imageResult = await testPool.query(
          'INSERT INTO item_images (item_id, image_url) VALUES ($1, $2) RETURNING id',
          [null, `https://example.com/item-${i}.jpg`]
        );
        
        const itemResult = await testPool.query(
          'INSERT INTO items (store_id, title, description, main_image_id, stock) VALUES ($1, $2, $3, $4, $5) RETURNING id',
          [storeId, `Item ${i.toString().padStart(2, '0')}`, `Description for item ${i}`, imageResult.rows[0].id, i + 1]
        );
        
        await testPool.query(
          'UPDATE item_images SET item_id = $1 WHERE id = $2',
          [itemResult.rows[0].id, imageResult.rows[0].id]
        );
      }
    });

    it('should handle large result sets with pagination', async () => {
      const storeId = storeIds[0];
      
      const page1Response = await request(app)
        .get(`/api/stores/${storeId}/items?page=1&limit=10`)
        .expect(200);

      expect(page1Response.body.items).toHaveLength(10);
      expect(page1Response.body.pagination.currentPage).toBe(1);
      expect(page1Response.body.pagination.hasNextPage).toBe(true);
      expect(page1Response.body.pagination.totalItems).toBe(27);

      const page2Response = await request(app)
        .get(`/api/stores/${storeId}/items?page=2&limit=10`)
        .expect(200);

      expect(page2Response.body.items).toHaveLength(10);
      expect(page2Response.body.pagination.currentPage).toBe(2);
      
      const page3Response = await request(app)
        .get(`/api/stores/${storeId}/items?page=3&limit=10`)
        .expect(200);

      expect(page3Response.body.items).toHaveLength(7);
      expect(page3Response.body.pagination.hasNextPage).toBe(false);
    });

    it('should respect performance limits', async () => {
      const response = await request(app)
        .get('/api/items?limit=200')
        .expect(400);

      expect(response.body.error).toBe('Limit cannot exceed 100 items');
    });
  });

  describe('Complex Search and Sorting', () => {
    it('should handle complex search with sorting', async () => {
      const searchResponse = await request(app)
        .get('/api/items?search=coffee&sort=search')
        .expect(200);

      expect(searchResponse.body.items).toHaveLength(2);
      
      const titles = searchResponse.body.items.map(item => item.title);
      expect(titles).toContain('Coffee Machine');
      expect(titles).toContain('Coffee Beans');
      
      expect(searchResponse.body.items[0].title).toBe('Coffee Beans');

      const alphaResponse = await request(app)
        .get('/api/items?sort=alphabetical')
        .expect(200);

      const alphaTitles = alphaResponse.body.items.map(item => item.title);
      const sortedTitles = [...alphaTitles].sort();
      expect(alphaTitles).toEqual(sortedTitles);
    });

    it('should handle combined filters', async () => {
      const response = await request(app)
        .get(`/api/items?store_id=${storeIds[1]}&search=coffee&sort=alphabetical`)
        .expect(200);

      expect(response.body.items).toHaveLength(2);
      expect(response.body.items[0].title).toBe('Coffee Beans');
      expect(response.body.items[1].title).toBe('Coffee Machine');
    });
  });

  describe('Stock Management Integration', () => {
    it('should handle multiple concurrent stock reductions', async () => {
      const itemId = itemIds[0]; 
      
      const purchases = [
        request(app).post(`/api/items/${itemId}/reduce-stock`).send({ amount: 1 }),
        request(app).post(`/api/items/${itemId}/reduce-stock`).send({ amount: 2 }),
        request(app).post(`/api/items/${itemId}/reduce-stock`).send({ amount: 1 })
      ];

      const responses = await Promise.all(purchases);
      
      responses.forEach(response => {
        expect(response.status).toBe(200);
      });

      const finalResponse = await request(app)
        .get(`/api/items/${itemId}`)
        .expect(200);

      expect(finalResponse.body.item.stock).toBe(1);

      await request(app)
        .post(`/api/items/${itemId}/reduce-stock`)
        .send({ amount: 2 })
        .expect(400);
    });

    it('should maintain data consistency during updates and stock changes', async () => {
      const itemId = itemIds[1]; 
      
      const updatePromise = request(app)
        .post(`/api/items/${itemId}/update`)
        .send({ title: 'Updated Wireless Mouse', description: 'Updated description' });
        
      const stockPromise = request(app)
        .post(`/api/items/${itemId}/reduce-stock`)
        .send({ amount: 5 });

      const [updateResponse, stockResponse] = await Promise.all([updatePromise, stockPromise]);

      expect(updateResponse.status).toBe(200);
      expect(stockResponse.status).toBe(200);

      const finalResponse = await request(app)
        .get(`/api/items/${itemId}`)
        .expect(200);

      expect(finalResponse.body.item.title).toBe('Updated Wireless Mouse');
      expect(finalResponse.body.item.stock).toBe(15);
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle database errors gracefully', async () => {
      const invalidItem = {
        store_id: storeIds[0],
        title: 'x'.repeat(300),
        description: 'Test description',
        main_image_url: 'https://example.com/test.jpg'
      };

      const response = await request(app)
        .post('/api/items/create')
        .send(invalidItem)
        .expect(500);

      expect(response.body.error).toBe('An internal server error occurred');
    });

    it('should handle invalid UUID formats consistently', async () => {
      const invalidUuid = 'not-a-uuid';
      
      const endpoints = [
        { method: 'get', path: `/api/items/${invalidUuid}` },
        { method: 'post', path: `/api/items/${invalidUuid}/update`, body: { title: 'test' } },
        { method: 'post', path: `/api/items/${invalidUuid}/delete` },
        { method: 'post', path: `/api/items/${invalidUuid}/reduce-stock`, body: { amount: 1 } },
        { method: 'get', path: `/api/stores/${invalidUuid}/items` }
      ];

      for (const endpoint of endpoints) {
        const req = request(app)[endpoint.method](endpoint.path);
        if (endpoint.body) {
          req.send(endpoint.body);
        }
        
        const response = await req.expect(400);
        expect(response.body.error).toMatch(/Invalid.*ID format/);
      }
    });

    it('should handle empty search results appropriately', async () => {
      const response = await request(app)
        .get('/api/items?search=nonexistentproduct12345')
        .expect(200);

      expect(response.body.items).toHaveLength(0);
      expect(response.body.pagination).toBeDefined();
    });
  });
});

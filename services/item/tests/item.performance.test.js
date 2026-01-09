const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { Pool } = require('pg');

const testDbConfig = {
  user: process.env.TEST_PG_USER || 'user_item_test',
  host: process.env.TEST_PG_HOST || 'localhost',
  database: process.env.TEST_PG_DATABASE || 'item_db_test',
  password: process.env.TEST_PG_PASSWORD || 'test_databasepassword123',
  port: process.env.TEST_PG_PORT || 5432,
};

describe('Item Performance Tests', () => {
  let testPool;
  let storeId;
  let itemIds = [];
  let multiImageItemIds = [];

  beforeAll(async () => {
    testPool = new Pool(testDbConfig);
    setPool(testPool);
    
    await testPool.query('DELETE FROM item_images');
    await testPool.query('DELETE FROM items');
    
    storeId = uuidv4();
    
    console.log('Setting up performance test data...');
    const batchSize = 50;
    const totalItems = 200;
    
    for (let batch = 0; batch < totalItems / batchSize; batch++) {
      const promises = [];
      
      for (let i = 0; i < batchSize; i++) {
        const itemIndex = batch * batchSize + i;
        
        promises.push(
          (async () => {
            const client = await testPool.connect();
            try {
              await client.query('BEGIN');
              
              const dummyResult = await client.query(
                'INSERT INTO items (store_id, title, description, main_image_id, stock) VALUES ($1, $2, $3, $4, $5) RETURNING id',
                [storeId, 'temp', 'temp', '00000000-0000-0000-0000-000000000000', 0]
              );
              const dummyItemId = dummyResult.rows[0].id;
              
              const imageResult = await client.query(
                'INSERT INTO item_images (item_id, image_url) VALUES ($1, $2) RETURNING id',
                [dummyItemId, `https://cdn.example.com/perf-item-${itemIndex}.jpg`]
              );
              
              const itemResult = await client.query(
                'UPDATE items SET title = $1, description = $2, main_image_id = $3, stock = $4 WHERE id = $5 RETURNING id',
                [
                  `Performance Test Item ${itemIndex.toString().padStart(3, '0')}`,
                  `Description for performance test item ${itemIndex}. This is a longer description to test with more realistic data.`,
                  imageResult.rows[0].id,
                  Math.floor(Math.random() * 100) + 1,
                  dummyItemId
                ]
              );
              
              const itemId = dummyItemId;
              itemIds.push(itemId);
              
              if (itemIndex % 10 === 0) {
                multiImageItemIds.push(itemId);
                for (let j = 1; j <= 3; j++) {
                  await client.query(
                    'INSERT INTO item_images (item_id, image_url) VALUES ($1, $2)',
                    [itemId, `https://cdn.example.com/perf-item-${itemIndex}-${j}.jpg`]
                  );
                }
              }
              
              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
          })()
        );
      }
      
      await Promise.all(promises);
      console.log(`Created batch ${batch + 1}/${totalItems / batchSize}`);
    }
    
    console.log(`Performance test setup complete: ${totalItems} items created`);
  });

  afterAll(async () => {
    if (testPool) {
      await testPool.query('DELETE FROM item_images');
      await testPool.query('DELETE FROM items');
      await testPool.end();
    }
  });

  describe('Response Time Tests', () => {
    it('should handle paginated store items quickly', async () => {
      const startTime = Date.now();
      
      const response = await request(app)
        .get(`/api/stores/${storeId}/items?page=1&limit=20`)
        .expect(200);

      const endTime = Date.now();
      const responseTime = endTime - startTime;

      expect(response.body.items).toHaveLength(20);
      expect(responseTime).toBeLessThan(500);
      expect(response.body.pagination.totalItems).toBe(200);
    });

    it('should handle search operations efficiently', async () => {
      const startTime = Date.now();
      
      const response = await request(app)
        .get('/api/items?search=Performance&limit=50')
        .expect(200);

      const endTime = Date.now();
      const responseTime = endTime - startTime;

      expect(responseTime).toBeLessThan(1000);
      expect(response.body.items.length).toBeGreaterThan(0);
    });

    it('should handle individual item retrieval quickly', async () => {
      const randomItemId = itemIds[Math.floor(Math.random() * itemIds.length)];
      
      const startTime = Date.now();
      
      const response = await request(app)
        .get(`/api/items/${randomItemId}`)
        .expect(200);

      const endTime = Date.now();
      const responseTime = endTime - startTime;

      expect(responseTime).toBeLessThan(200);
      expect(response.body.item).toBeDefined();
    });

    it('should handle alphabetical sorting efficiently', async () => {
      const startTime = Date.now();
      
      const response = await request(app)
        .get('/api/items?sort=alphabetical&limit=100')
        .expect(200);

      const endTime = Date.now();
      const responseTime = endTime - startTime;

      expect(responseTime).toBeLessThan(1500);
      expect(response.body.items).toHaveLength(100);
      
      const titles = response.body.items.map(item => item.title);
      const sortedTitles = [...titles].sort();
      expect(titles).toEqual(sortedTitles);
    });
  });

  describe('Concurrent Operations', () => {
    it('should handle multiple concurrent read requests', async () => {
      const concurrentRequests = 20;
      const promises = [];

      const startTime = Date.now();

      for (let i = 0; i < concurrentRequests; i++) {
        promises.push(
          request(app)
            .get(`/api/stores/${storeId}/items?page=${(i % 10) + 1}&limit=20`)
            .expect(200)
        );
      }

      const responses = await Promise.all(promises);
      const endTime = Date.now();
      const totalTime = endTime - startTime;

      expect(totalTime).toBeLessThan(3000);
      expect(responses).toHaveLength(concurrentRequests);
      
      responses.forEach(response => {
        expect(response.body.items).toBeDefined();
        expect(response.body.items.length).toBeGreaterThan(0);
      });
    });

    it('should handle concurrent stock reduction operations', async () => {
      const testItemIds = itemIds.slice(0, 10);
      const promises = [];

      const startTime = Date.now();

      testItemIds.forEach((itemId, index) => {
        promises.push(
          request(app)
            .post(`/api/items/${itemId}/reduce-stock`)
            .send({ amount: 1 })
            .expect(200)
        );
      });

      const responses = await Promise.all(promises);
      const endTime = Date.now();
      const totalTime = endTime - startTime;

      expect(totalTime).toBeLessThan(2000);
      expect(responses).toHaveLength(testItemIds.length);
      
      responses.forEach(response => {
        expect(response.body.message).toBe('Stock reduced successfully');
        expect(response.body.item.reduced_amount).toBe(1);
      });
    });

    it('should handle mixed read/write operations efficiently', async () => {
      const operations = [];
      const startTime = Date.now();

      for (let i = 0; i < 15; i++) {
        if (i % 3 === 0) {
          operations.push(
            request(app)
              .get(`/api/items/${itemIds[i]}`)
              .expect(200)
          );
        } else if (i % 3 === 1) {
          operations.push(
            request(app)
              .get(`/api/items?search=Test&page=${Math.floor(i/3) + 1}&limit=10`)
              .expect(200)
          );
        } else {
          operations.push(
            request(app)
              .post(`/api/items/${itemIds[i]}/update`)
              .send({ description: `Updated description ${i} at ${Date.now()}` })
              .expect(200)
          );
        }
      }

      const responses = await Promise.all(operations);
      const endTime = Date.now();
      const totalTime = endTime - startTime;

      expect(totalTime).toBeLessThan(4000);
      expect(responses).toHaveLength(15);
    });
  });

  describe('Large Dataset Operations', () => {
    it('should handle large pagination efficiently', async () => {
      const startTime = Date.now();
      
      const response = await request(app)
        .get(`/api/stores/${storeId}/items?page=2&limit=100`)
        .expect(200);

      const endTime = Date.now();
      const responseTime = endTime - startTime;

      expect(responseTime).toBeLessThan(1000);
      expect(response.body.items).toHaveLength(100);
      expect(response.body.pagination.currentPage).toBe(2);
    });

    it('should handle complex search with large results efficiently', async () => {
      const startTime = Date.now();
      
      const response = await request(app)
        .get('/api/items?search=Item&sort=search&limit=100')
        .expect(200);

      const endTime = Date.now();
      const responseTime = endTime - startTime;

      expect(responseTime).toBeLessThan(1500);
      expect(response.body.items).toHaveLength(100);
    });

    it('should maintain performance with items having multiple images', async () => {
      const multiImageItems = multiImageItemIds.slice(0, 5);
      
      const startTime = Date.now();
      
      const promises = multiImageItems.map(itemId =>
        request(app)
          .get(`/api/items/${itemId}`)
          .expect(200)
      );

      const responses = await Promise.all(promises);
      const endTime = Date.now();
      const responseTime = endTime - startTime;

      expect(responseTime).toBeLessThan(1000);
      
      responses.forEach(response => {
        expect(response.body.item.images.length).toBeGreaterThan(1);
      });
    });
  });

  describe('Memory and Resource Usage', () => {
    it('should handle rapid successive requests without memory issues', async () => {
      const iterations = 50;
      const batchSize = 5;

      for (let batch = 0; batch < iterations / batchSize; batch++) {
        const promises = [];
        
        for (let i = 0; i < batchSize; i++) {
          promises.push(
            request(app)
              .get(`/api/stores/${storeId}/items?page=${(batch * batchSize + i) % 10 + 1}&limit=20`)
              .expect(200)
          );
        }

        const responses = await Promise.all(promises);
        
        responses.forEach(response => {
          expect(response.body.items).toBeDefined();
          expect(Array.isArray(response.body.items)).toBe(true);
        });

        await new Promise(resolve => setTimeout(resolve, 10));
      }
    });

    it('should handle create/delete cycles efficiently', async () => {
      const cycles = 10;
      const createdItems = [];

      for (let i = 0; i < cycles; i++) {
        const startTime = Date.now();
        
        const createResponse = await request(app)
          .post('/api/items/create')
          .send({
            store_id: storeId,
            title: `Temp Item ${i}`,
            description: 'Temporary item for performance testing',
            main_image_url: `https://example.com/temp-${i}.jpg`,
            stock: 5
          })
          .expect(201);

        createdItems.push(createResponse.body.item.id);

        await request(app)
          .get(`/api/items/${createResponse.body.item.id}`)
          .expect(200);

        await request(app)
          .post(`/api/items/${createResponse.body.item.id}/update`)
          .send({ title: `Updated Temp Item ${i}` })
          .expect(200);

        await request(app)
          .post(`/api/items/${createResponse.body.item.id}/delete`)
          .expect(200);

        const endTime = Date.now();
        const cycleTime = endTime - startTime;

        expect(cycleTime).toBeLessThan(1000);
      }
    });
  });
});

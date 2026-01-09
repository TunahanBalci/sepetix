const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { getTestPool } = require('./setup');

describe('Cart Microservice - Performance Tests', () => {
  let testPool;
  let testUserIds;
  let testItemIds;

  beforeEach(async () => {
    testPool = getTestPool();
    setPool(testPool);
    
    // Generate test data
    testUserIds = Array.from({ length: 10 }, () => uuidv4());
    testItemIds = Array.from({ length: 20 }, () => uuidv4());
  });

  describe('Load Testing', () => {
    test('should handle multiple concurrent add operations', async () => {
      const startTime = Date.now();
      const promises = [];

      // Create 50 concurrent add operations
      for (let i = 0; i < 50; i++) {
        const userId = testUserIds[i % testUserIds.length];
        const itemId = testItemIds[i % testItemIds.length];
        
        promises.push(
          request(app)
            .post(`/api/cart/${userId}/items`)
            .send({
              item_id: itemId,
              quantity: Math.floor(Math.random() * 5) + 1
            })
        );
      }

      const responses = await Promise.all(promises);
      const endTime = Date.now();
      const duration = endTime - startTime;

      // All requests should complete within reasonable time (5 seconds)
      expect(duration).toBeLessThan(5000);

      // All requests should succeed
      responses.forEach(response => {
        expect([200, 201]).toContain(response.status);
      });

      // Verify data integrity
      for (const userId of testUserIds) {
        const cartResponse = await request(app).get(`/api/cart/${userId}`);
        expect(cartResponse.status).toBe(200);
        expect(cartResponse.body.cart_items).toBeDefined();
      }
    });

    test('should handle multiple concurrent cart reads', async () => {
      // First, populate some carts
      for (let i = 0; i < 5; i++) {
        await request(app)
          .post(`/api/cart/${testUserIds[i]}/items`)
          .send({
            item_id: testItemIds[i],
            quantity: 2
          });
      }

      const startTime = Date.now();
      const promises = [];

      // Create 100 concurrent read operations
      for (let i = 0; i < 100; i++) {
        const userId = testUserIds[i % 5]; // Only read from users with data
        promises.push(request(app).get(`/api/cart/${userId}`));
      }

      const responses = await Promise.all(promises);
      const endTime = Date.now();
      const duration = endTime - startTime;

      // All reads should complete within reasonable time (3 seconds)
      expect(duration).toBeLessThan(3000);

      // All requests should succeed
      responses.forEach(response => {
        expect(response.status).toBe(200);
        expect(response.body.cart_items).toBeDefined();
      });
    });

    test('should handle mixed operations efficiently', async () => {
      const startTime = Date.now();
      const promises = [];

      // Mix of different operations
      for (let i = 0; i < 30; i++) {
        const userId = testUserIds[i % testUserIds.length];
        const itemId = testItemIds[i % testItemIds.length];

        if (i % 4 === 0) {
          // Add operation
          promises.push(
            request(app)
              .post(`/api/cart/${userId}/items`)
              .send({
                item_id: itemId,
                quantity: 1
              })
          );
        } else if (i % 4 === 1) {
          // Read operation
          promises.push(request(app).get(`/api/cart/${userId}`));
        } else if (i % 4 === 2) {
          // Update operation (might fail if item doesn't exist, that's ok)
          promises.push(
            request(app)
              .put(`/api/cart/${userId}/items/${itemId}`)
              .send({
                quantity: 2
              })
          );
        } else {
          // Remove operation (might fail if item doesn't exist, that's ok)
          promises.push(
            request(app)
              .delete(`/api/cart/${userId}/items/${itemId}`)
          );
        }
      }

      const responses = await Promise.all(promises);
      const endTime = Date.now();
      const duration = endTime - startTime;

      // Mixed operations should complete within reasonable time (4 seconds)
      expect(duration).toBeLessThan(4000);

      // Most requests should succeed (some updates/deletes might fail due to missing items)
      const successCount = responses.filter(response => response.status < 400).length;
      expect(successCount).toBeGreaterThan(15); // At least half should succeed
    });

    test('should handle checkout operations under load', async () => {
      // First, populate carts with items sequentially to avoid race conditions
      for (let i = 0; i < 10; i++) {
        for (let j = 0; j < 3; j++) {
          await request(app)
            .post(`/api/cart/${testUserIds[i]}/items`)
            .send({
              item_id: testItemIds[j],
              quantity: Math.floor(Math.random() * 3) + 1
            });
        }
      }

      const startTime = Date.now();
      const promises = [];

      // Create concurrent checkout operations
      for (let i = 0; i < 10; i++) {
        promises.push(
          request(app).post(`/api/cart/${testUserIds[i]}/checkout`)
        );
      }

      const responses = await Promise.all(promises);
      const endTime = Date.now();
      const duration = endTime - startTime;

      // Checkouts should complete within reasonable time (3 seconds)
      expect(duration).toBeLessThan(3000);

      // All checkouts should succeed
      responses.forEach(response => {
        expect(response.status).toBe(200);
        expect(response.body.message).toBe('Cart checkout successful');
        expect(response.body.items).toBeDefined();
      });

      // Verify most carts are empty after checkout
      let emptyCartsCount = 0;
      for (let i = 0; i < 10; i++) {
        const cartResponse = await request(app).get(`/api/cart/${testUserIds[i]}`);
        if (cartResponse.body.total_items === 0) {
          emptyCartsCount++;
        }
      }
      expect(emptyCartsCount).toBe(10); // All carts should be empty after successful checkout
    });
  });

  describe('Memory and Resource Usage', () => {
    test('should not leak memory with many operations', async () => {
      const initialMemory = process.memoryUsage().heapUsed;
      
      // Perform many operations
      for (let batch = 0; batch < 10; batch++) {
        const promises = [];
        
        for (let i = 0; i < 20; i++) {
          const userId = testUserIds[i % testUserIds.length];
          const itemId = testItemIds[i % testItemIds.length];
          
          promises.push(
            request(app)
              .post(`/api/cart/${userId}/items`)
              .send({
                item_id: itemId,
                quantity: 1
              })
          );
        }
        
        await Promise.all(promises);
        
        // Clean up this batch
        const cleanupPromises = [];
        for (let i = 0; i < testUserIds.length; i++) {
          cleanupPromises.push(
            request(app).post(`/api/cart/${testUserIds[i]}/checkout`)
          );
        }
        await Promise.allSettled(cleanupPromises); // Use allSettled to ignore 404s
      }

      // Force garbage collection if available
      if (global.gc) {
        global.gc();
      }

      const finalMemory = process.memoryUsage().heapUsed;
      const memoryIncrease = finalMemory - initialMemory;
      
      // Memory increase should be reasonable (less than 50MB)
      expect(memoryIncrease).toBeLessThan(50 * 1024 * 1024);
    });

    test('should handle large cart sizes efficiently', async () => {
      const userId = testUserIds[0];
      const startTime = Date.now();

      // Add 100 different items to cart sequentially to avoid race conditions
      for (let i = 0; i < 100; i++) {
        await request(app)
          .post(`/api/cart/${userId}/items`)
          .send({
            item_id: uuidv4(), // Use unique IDs to avoid quantity updates
            quantity: 1
          });
      }

      const addTime = Date.now() - startTime;

      // Reading large cart should be fast
      const readStartTime = Date.now();
      const cartResponse = await request(app).get(`/api/cart/${userId}`);
      const readTime = Date.now() - readStartTime;

      expect(cartResponse.status).toBe(200);
      expect(cartResponse.body.total_items).toBe(100);
      
      // Add operations should complete within reasonable time (10 seconds for sequential)
      expect(addTime).toBeLessThan(10000);
      
      // Reading large cart should be fast (under 500ms)
      expect(readTime).toBeLessThan(500);

      // Checkout large cart should be efficient
      const checkoutStartTime = Date.now();
      const checkoutResponse = await request(app).post(`/api/cart/${userId}/checkout`);
      const checkoutTime = Date.now() - checkoutStartTime;

      expect(checkoutResponse.status).toBe(200);
      expect(checkoutResponse.body.total_items).toBe(100);
      
      // Checkout should complete within reasonable time (2 seconds)
      expect(checkoutTime).toBeLessThan(2000);
    });
  });

  describe('Database Performance', () => {
    test('should efficiently handle database connections', async () => {
      // This test verifies that our connection pooling works correctly
      const promises = [];

      // Create many concurrent operations that require database connections
      for (let i = 0; i < 50; i++) {
        const userId = testUserIds[i % testUserIds.length];
        const itemId = testItemIds[i % testItemIds.length];
        
        promises.push(
          request(app)
            .post(`/api/cart/${userId}/items`)
            .send({
              item_id: itemId,
              quantity: 1
            })
        );
      }

      const startTime = Date.now();
      const responses = await Promise.all(promises);
      const endTime = Date.now();
      const duration = endTime - startTime;

      // All operations should complete successfully
      responses.forEach(response => {
        expect([200, 201]).toContain(response.status);
      });

      // Should complete within reasonable time indicating good connection handling
      expect(duration).toBeLessThan(3000);
    });

    test('should handle transaction rollbacks efficiently', async () => {
      const userId = testUserIds[0];
      
      // Create a cart first
      await request(app)
        .post(`/api/cart/${userId}/items`)
        .send({
          item_id: testItemIds[0],
          quantity: 1
        });

      const startTime = Date.now();
      const promises = [];

      // Create operations that will fail and require rollbacks
      for (let i = 0; i < 20; i++) {
        promises.push(
          request(app)
            .put(`/api/cart/${userId}/items/${uuidv4()}`) // Non-existent item
            .send({
              quantity: 5
            })
        );
      }

      const responses = await Promise.all(promises);
      const endTime = Date.now();
      const duration = endTime - startTime;

      // All should fail with 404
      responses.forEach(response => {
        expect(response.status).toBe(404);
      });

      // Rollbacks should be fast
      expect(duration).toBeLessThan(2000);

      // Original cart should be intact
      const cartResponse = await request(app).get(`/api/cart/${userId}`);
      expect(cartResponse.body.total_items).toBe(1);
    });
  });

  describe('Response Time Benchmarks', () => {
    test('should have acceptable response times for all operations', async () => {
      const userId = testUserIds[0];
      const itemId = testItemIds[0];

      // Test add operation response time
      const addStart = Date.now();
      const addResponse = await request(app)
        .post(`/api/cart/${userId}/items`)
        .send({
          item_id: itemId,
          quantity: 1
        });
      const addTime = Date.now() - addStart;

      expect(addResponse.status).toBe(201);
      expect(addTime).toBeLessThan(500); // Should be under 500ms

      // Test read operation response time
      const readStart = Date.now();
      const readResponse = await request(app).get(`/api/cart/${userId}`);
      const readTime = Date.now() - readStart;

      expect(readResponse.status).toBe(200);
      expect(readTime).toBeLessThan(200); // Should be under 200ms

      // Test update operation response time
      const updateStart = Date.now();
      const updateResponse = await request(app)
        .put(`/api/cart/${userId}/items/${itemId}`)
        .send({
          quantity: 5
        });
      const updateTime = Date.now() - updateStart;

      expect(updateResponse.status).toBe(200);
      expect(updateTime).toBeLessThan(300); // Should be under 300ms

      // Test checkout operation response time
      const checkoutStart = Date.now();
      const checkoutResponse = await request(app).post(`/api/cart/${userId}/checkout`);
      const checkoutTime = Date.now() - checkoutStart;

      expect(checkoutResponse.status).toBe(200);
      expect(checkoutTime).toBeLessThan(400); // Should be under 400ms
    });
  });
});

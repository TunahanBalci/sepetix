const request = require('supertest');
const { app, setPool, createPool } = require('../app');
const { 
  setupTestDatabase, 
  cleanupTestDatabase, 
  closeTestDatabase,
  testDbConfig,
  generateTestUUID 
} = require('./setup');

describe('Saved Items Integration Tests', () => {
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

  describe('Complete User Workflow', () => {
    test('should handle complete saved items workflow', async () => {
      const userId = generateTestUUID();
      const itemId1 = generateTestUUID();
      const itemId2 = generateTestUUID();
      const itemId3 = generateTestUUID();

      // Step 1: Check initially no items saved
      let response = await request(app)
        .get(`/api/saved/${userId}`)
        .expect(200);
      expect(response.body.saved_items).toHaveLength(0);

      // Step 2: Check specific item is not saved
      response = await request(app)
        .get(`/api/saved/${userId}/check/${itemId1}`)
        .expect(200);
      expect(response.body.is_saved).toBe(false);

      // Step 3: Add first item
      response = await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId1 })
        .expect(201);
      expect(response.body.message).toBe('Item added to saved list successfully');

      // Step 4: Check item is now saved
      response = await request(app)
        .get(`/api/saved/${userId}/check/${itemId1}`)
        .expect(200);
      expect(response.body.is_saved).toBe(true);

      // Step 5: Add more items
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId2 })
        .expect(201);

      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId3 })
        .expect(201);

      // Step 6: Get all saved items
      response = await request(app)
        .get(`/api/saved/${userId}`)
        .expect(200);
      expect(response.body.saved_items).toHaveLength(3);
      expect(response.body.pagination.totalItems).toBe(3);

      // Step 7: Remove one item
      response = await request(app)
        .delete(`/api/saved/${userId}/remove/${itemId2}`)
        .expect(200);
      expect(response.body.message).toBe('Item removed from saved list successfully');

      // Step 8: Verify item was removed
      response = await request(app)
        .get(`/api/saved/${userId}`)
        .expect(200);
      expect(response.body.saved_items).toHaveLength(2);

      const remainingItemIds = response.body.saved_items.map(item => item.item_id);
      expect(remainingItemIds).toContain(itemId1);
      expect(remainingItemIds).toContain(itemId3);
      expect(remainingItemIds).not.toContain(itemId2);

      // Step 9: Get and remove item (for cart transfer)
      response = await request(app)
        .post(`/api/saved/${userId}/get-and-remove/${itemId1}`)
        .expect(200);
      expect(response.body.message).toBe('Item retrieved and removed from saved list successfully');

      // Step 10: Verify final state
      response = await request(app)
        .get(`/api/saved/${userId}`)
        .expect(200);
      expect(response.body.saved_items).toHaveLength(1);
      expect(response.body.saved_items[0].item_id).toBe(itemId3);
    });

    test('should handle multiple users independently', async () => {
      const user1Id = generateTestUUID();
      const user2Id = generateTestUUID();
      const itemId1 = generateTestUUID();
      const itemId2 = generateTestUUID();

      // User 1 adds item 1
      await request(app)
        .post(`/api/saved/${user1Id}/add`)
        .send({ item_id: itemId1 })
        .expect(201);

      // User 2 adds item 2
      await request(app)
        .post(`/api/saved/${user2Id}/add`)
        .send({ item_id: itemId2 })
        .expect(201);

      // Verify User 1 has only item 1
      let response = await request(app)
        .get(`/api/saved/${user1Id}`)
        .expect(200);
      expect(response.body.saved_items).toHaveLength(1);
      expect(response.body.saved_items[0].item_id).toBe(itemId1);

      // Verify User 2 has only item 2
      response = await request(app)
        .get(`/api/saved/${user2Id}`)
        .expect(200);
      expect(response.body.saved_items).toHaveLength(1);
      expect(response.body.saved_items[0].item_id).toBe(itemId2);

      // Verify cross-checks
      response = await request(app)
        .get(`/api/saved/${user1Id}/check/${itemId2}`)
        .expect(200);
      expect(response.body.is_saved).toBe(false);

      response = await request(app)
        .get(`/api/saved/${user2Id}/check/${itemId1}`)
        .expect(200);
      expect(response.body.is_saved).toBe(false);
    });

    test('should handle concurrent operations correctly', async () => {
      const userId = generateTestUUID();
      const itemIds = [];
      
      // Generate 10 item IDs
      for (let i = 0; i < 10; i++) {
        itemIds.push(generateTestUUID());
      }

      // Add all items concurrently
      const addPromises = itemIds.map(itemId => 
        request(app)
          .post(`/api/saved/${userId}/add`)
          .send({ item_id: itemId })
      );

      const addResults = await Promise.all(addPromises);
      
      // All should succeed
      addResults.forEach(result => {
        expect(result.status).toBe(201);
      });

      // Verify all items were added
      const response = await request(app)
        .get(`/api/saved/${userId}`)
        .expect(200);
      expect(response.body.saved_items).toHaveLength(10);

      // Remove half the items concurrently
      const removePromises = itemIds.slice(0, 5).map(itemId => 
        request(app).delete(`/api/saved/${userId}/remove/${itemId}`)
      );

      const removeResults = await Promise.all(removePromises);
      
      // All removals should succeed
      removeResults.forEach(result => {
        expect(result.status).toBe(200);
      });

      // Verify final state
      const finalResponse = await request(app)
        .get(`/api/saved/${userId}`)
        .expect(200);
      expect(finalResponse.body.saved_items).toHaveLength(5);
    });
  });

  describe('Edge Cases and Error Scenarios', () => {
    test('should handle database transaction rollback on error', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      // Add item successfully
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      // Try to add same item again (should rollback)
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(409);

      // Verify database state is consistent
      const savedList = await testPool.query(
        'SELECT * FROM saved WHERE user_id = $1',
        [userId]
      );
      expect(savedList.rowCount).toBe(1);

      const savedItems = await testPool.query(
        'SELECT * FROM saved_items WHERE saved_id = $1',
        [savedList.rows[0].id]
      );
      expect(savedItems.rowCount).toBe(1);
    });

    test('should handle large number of saved items efficiently', async () => {
      const userId = generateTestUUID();
      const itemCount = 100;
      const itemIds = [];

      // Generate item IDs
      for (let i = 0; i < itemCount; i++) {
        itemIds.push(generateTestUUID());
      }

      // Add items in batches to avoid timeout
      const batchSize = 10;
      for (let i = 0; i < itemCount; i += batchSize) {
        const batch = itemIds.slice(i, i + batchSize);
        const promises = batch.map(itemId => 
          request(app)
            .post(`/api/saved/${userId}/add`)
            .send({ item_id: itemId })
        );
        await Promise.all(promises);
      }

      // Test pagination with large dataset
      const response = await request(app)
        .get(`/api/saved/${userId}?page=1&limit=20`)
        .expect(200);

      expect(response.body.saved_items).toHaveLength(20);
      expect(response.body.pagination).toEqual({
        currentPage: 1,
        totalPages: 5,
        totalItems: 100,
        hasNextPage: true,
        hasPrevPage: false
      });

      // Test performance of check operation
      const checkStart = Date.now();
      await request(app)
        .get(`/api/saved/${userId}/check/${itemIds[50]}`)
        .expect(200);
      const checkTime = Date.now() - checkStart;
      
      // Should complete within reasonable time (less than 1 second)
      expect(checkTime).toBeLessThan(1000);
    });

    test('should maintain referential integrity on cascade delete', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      // Add item
      await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: itemId })
        .expect(201);

      // Get saved list ID
      const savedList = await testPool.query(
        'SELECT id FROM saved WHERE user_id = $1',
        [userId]
      );
      const savedListId = savedList.rows[0].id;

      // Verify saved item exists
      let savedItems = await testPool.query(
        'SELECT * FROM saved_items WHERE saved_id = $1',
        [savedListId]
      );
      expect(savedItems.rowCount).toBe(1);

      // Delete saved list (should cascade delete saved items)
      await testPool.query('DELETE FROM saved WHERE id = $1', [savedListId]);

      // Verify saved items were also deleted
      savedItems = await testPool.query(
        'SELECT * FROM saved_items WHERE saved_id = $1',
        [savedListId]
      );
      expect(savedItems.rowCount).toBe(0);
    });

    test('should handle malformed JSON gracefully', async () => {
      const userId = generateTestUUID();

      const response = await request(app)
        .post(`/api/saved/${userId}/add`)
        .set('Content-Type', 'application/json')
        .send('{"item_id": invalid}')
        .expect(400);

      // Should receive a 400 error for malformed JSON
      expect(response.status).toBe(400);
    });

    test('should handle very long UUID-like strings', async () => {
      const userId = generateTestUUID();
      const longString = 'a'.repeat(100);

      const response = await request(app)
        .post(`/api/saved/${userId}/add`)
        .send({ item_id: longString })
        .expect(400);

      expect(response.body.error).toBe('Valid item ID is required');
    });
  });

  describe('Performance and Load Testing', () => {
    test('should handle rapid successive operations', async () => {
      const userId = generateTestUUID();
      const itemId = generateTestUUID();

      // Rapid add/remove cycles
      for (let i = 0; i < 5; i++) {
        await request(app)
          .post(`/api/saved/${userId}/add`)
          .send({ item_id: itemId })
          .expect(201);

        await request(app)
          .delete(`/api/saved/${userId}/remove/${itemId}`)
          .expect(200);
      }

      // Final verification
      const response = await request(app)
        .get(`/api/saved/${userId}`)
        .expect(200);
      expect(response.body.saved_items).toHaveLength(0);
    });

    test('should maintain performance with multiple concurrent users', async () => {
      const userCount = 20;
      const itemsPerUser = 5;
      const users = [];

      // Generate users and items
      for (let i = 0; i < userCount; i++) {
        users.push({
          userId: generateTestUUID(),
          itemIds: Array.from({ length: itemsPerUser }, () => generateTestUUID())
        });
      }

      // All users add their items concurrently
      const allAddPromises = users.flatMap(user => 
        user.itemIds.map(itemId => 
          request(app)
            .post(`/api/saved/${user.userId}/add`)
            .send({ item_id: itemId })
        )
      );

      const startTime = Date.now();
      const results = await Promise.all(allAddPromises);
      const endTime = Date.now();

      // All operations should succeed
      results.forEach(result => {
        expect(result.status).toBe(201);
      });

      // Should complete within reasonable time (5 seconds for 100 operations)
      expect(endTime - startTime).toBeLessThan(5000);

      // Verify each user has correct number of items
      const verificationPromises = users.map(user => 
        request(app).get(`/api/saved/${user.userId}`)
      );

      const verificationResults = await Promise.all(verificationPromises);
      verificationResults.forEach(result => {
        expect(result.status).toBe(200);
        expect(result.body.saved_items).toHaveLength(itemsPerUser);
      });
    });
  });
});

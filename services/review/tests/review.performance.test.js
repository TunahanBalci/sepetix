const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { setupTestDatabase, getTestPool, cleanupTestDatabase } = require('./setup');

describe('Review Performance Tests', () => {
  let testPool;
  
  beforeAll(async () => {
    testPool = await setupTestDatabase();
    setPool(testPool);
  });

  beforeEach(async () => {
    await cleanupTestDatabase();
  });

  describe('Large Dataset Performance', () => {
    test('should handle large number of reviews for pagination efficiently', async () => {
      const itemId = uuidv4();
      const batchSize = 100;
      const totalReviews = 500;

      const startTime = Date.now();
      
      for (let batch = 0; batch < totalReviews / batchSize; batch++) {
        const values = [];
        const placeholders = [];
        
        for (let i = 0; i < batchSize; i++) {
          const index = batch * batchSize + i;
          values.push(Math.floor(Math.random() * 5) + 1); // rating
          values.push(`Review comment ${index}`); // comment
          values.push(uuidv4()); // user_id
          values.push(itemId); // item_id
          
          const paramIndex = i * 4;
          placeholders.push(`($${paramIndex + 1}, $${paramIndex + 2}, $${paramIndex + 3}, $${paramIndex + 4})`);
        }
        
        await testPool.query(
          `INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ${placeholders.join(', ')}`,
          values
        );
      }

      const insertTime = Date.now() - startTime;
      expect(insertTime).toBeLessThan(10000); // 10 seconds

      const paginationStartTime = Date.now();
      
      const response = await request(app)
        .get(`/api/item/${itemId}/reviews?page=5&limit=20`)
        .expect(200);

      const paginationTime = Date.now() - paginationStartTime;
      
      expect(response.body.reviews).toHaveLength(20);
      expect(response.body.pagination.totalReviews).toBe(totalReviews);
      expect(paginationTime).toBeLessThan(1000); // 1 second
    });

    test('should handle concurrent review creation efficiently', async () => {
      const itemId = uuidv4();
      const concurrentRequests = 20;
      
      const startTime = Date.now();
      
      const promises = Array.from({ length: concurrentRequests }, (_, i) => {
        return request(app)
          .post('/api/reviews')
          .send({
            rating: Math.floor(Math.random() * 5) + 1,
            comment: `Concurrent review ${i}`,
            user_id: uuidv4(),
            item_id: itemId
          });
      });

      const results = await Promise.all(promises);
      const totalTime = Date.now() - startTime;

      results.forEach(result => {
        expect(result.status).toBe(201);
      });

      expect(totalTime).toBeLessThan(5000);
    });

    test('should efficiently calculate average rating with many reviews', async () => {
      const itemId = uuidv4();
      const numberOfReviews = 200;
      
      const values = [];
      const placeholders = [];
      
      for (let i = 0; i < numberOfReviews; i++) {
        values.push(((i % 5) + 1)); 
        values.push(`Review ${i}`);
        values.push(uuidv4());
        values.push(itemId);
        
        const paramIndex = i * 4;
        placeholders.push(`($${paramIndex + 1}, $${paramIndex + 2}, $${paramIndex + 3}, $${paramIndex + 4})`);
      }
      
      await testPool.query(
        `INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ${placeholders.join(', ')}`,
        values
      );

      const startTime = Date.now();
      
      const response = await request(app)
        .get(`/api/item/${itemId}/reviews?page=1&limit=50`)
        .expect(200);

      const queryTime = Date.now() - startTime;

      expect(response.body.averageRating).toBe(3); 
      expect(response.body.pagination.totalReviews).toBe(numberOfReviews);
      expect(queryTime).toBeLessThan(1000);
    });
  });

  describe('Memory Usage Tests', () => {
    test('should handle large result sets without memory issues', async () => {
      const userId = uuidv4();
      const numberOfReviews = 100;

      for (let i = 0; i < numberOfReviews; i++) {
        await testPool.query(
          'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
          [5, `Review ${i}`, userId, uuidv4()]
        );
      }

      const response = await request(app)
        .get(`/api/user/${userId}/reviews?limit=100`)
        .expect(200);

      expect(response.body.reviews).toHaveLength(100);
      expect(response.body.pagination.totalReviews).toBe(numberOfReviews);
    });
  });

  describe('Database Connection Performance', () => {
    test('should handle multiple rapid requests efficiently', async () => {
      const userId = uuidv4();
      const numberOfRequests = 10;
      
      const startTime = Date.now();
      
      const promises = Array.from({ length: numberOfRequests }, () => {
        return request(app)
          .get(`/api/user/${userId}/reviews`)
          .expect(200);
      });

      await Promise.all(promises);
      const totalTime = Date.now() - startTime;

      expect(totalTime).toBeLessThan(3000);
    });

    test('should handle transaction rollbacks efficiently', async () => {
      const userId = uuidv4();
      const itemId = uuidv4();
      
      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [5, 'First review', userId, itemId]
      );

      const startTime = Date.now();
      
      const response = await request(app)
        .post('/api/reviews')
        .send({
          rating: 4,
          comment: 'Duplicate review',
          user_id: userId,
          item_id: itemId
        });

      const rollbackTime = Date.now() - startTime;

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('User has already reviewed this item');
      expect(rollbackTime).toBeLessThan(500);
    });
  });

  describe('Sorting Performance', () => {
    test('should efficiently sort large datasets', async () => {
      const itemId = uuidv4();
      const numberOfReviews = 100;

      for (let i = 0; i < numberOfReviews; i++) {
        await testPool.query(
          'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
          [Math.floor(Math.random() * 5) + 1, `Review ${i}`, uuidv4(), itemId]
        );
      }

      const sortOptions = ['newest', 'oldest', 'rating_high', 'rating_low'];
      
      for (const sort of sortOptions) {
        const startTime = Date.now();
        
        const response = await request(app)
          .get(`/api/item/${itemId}/reviews?sort=${sort}&limit=50`)
          .expect(200);

        const sortTime = Date.now() - startTime;

        expect(response.body.reviews).toHaveLength(50);
        expect(sortTime).toBeLessThan(1000);
      }
    });
  });
});

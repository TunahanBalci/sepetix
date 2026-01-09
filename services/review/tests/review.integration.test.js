const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { setupTestDatabase, getTestPool, cleanupTestDatabase } = require('./setup');

describe('Review Integration Tests', () => {
  let testPool;
  
  beforeAll(async () => {
    testPool = await setupTestDatabase();
    setPool(testPool);
  });

  beforeEach(async () => {
    await cleanupTestDatabase();
  });

  describe('POST /api/reviews', () => {
    test('should create a new review successfully', async () => {
      const userId = uuidv4();
      const itemId = uuidv4();
      const reviewData = {
        rating: 5,
        comment: 'Great product!',
        user_id: userId,
        item_id: itemId
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData)
        .expect(201);

      expect(response.body.message).toBe('Review created successfully');
      expect(response.body.review).toHaveProperty('id');
      expect(response.body.review.rating).toBe(5);
      expect(response.body.review.comment).toBe('Great product!');
      expect(response.body.review.user_id).toBe(userId);
      expect(response.body.review.item_id).toBe(itemId);
      expect(response.body.review).toHaveProperty('created_at');
    });

    test('should reject review with invalid rating', async () => {
      const reviewData = {
        rating: 6,
        comment: 'Great product!',
        user_id: uuidv4(),
        item_id: uuidv4()
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData)
        .expect(400);

      expect(response.body.error).toBe('Rating must be between 0 and 5');
    });

    test('should reject review with comment too long', async () => {
      const longComment = 'a'.repeat(501); 
      const reviewData = {
        rating: 5,
        comment: longComment,
        user_id: uuidv4(),
        item_id: uuidv4()
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData)
        .expect(400);

      expect(response.body.error).toBe('Comment cannot exceed 500 characters');
    });

    test('should reject duplicate review from same user for same item', async () => {
      const userId = uuidv4();
      const itemId = uuidv4();
      const reviewData = {
        rating: 5,
        comment: 'Great product!',
        user_id: userId,
        item_id: itemId
      };

      await request(app)
        .post('/api/reviews')
        .send(reviewData)
        .expect(201);

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData)
        .expect(400);

      expect(response.body.error).toBe('User has already reviewed this item');
    });

    test('should reject review with missing required fields', async () => {
      const incompleteData = {
        rating: 5,
        comment: 'Great product!'
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(incompleteData)
        .expect(400);

      expect(response.body.error).toBe('User ID is required');
    });

    test('should reject review with invalid UUID format', async () => {
      const reviewData = {
        rating: 5,
        comment: 'Great product!',
        user_id: 'invalid-uuid',
        item_id: uuidv4()
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData)
        .expect(400);

      expect(response.body.error).toBe('Invalid user ID format');
    });
  });

  describe('GET /api/user/:userId/reviews', () => {
    test('should get user reviews with pagination', async () => {
      const userId = uuidv4();
      const itemId1 = uuidv4();
      const itemId2 = uuidv4();

      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [5, 'Great product!', userId, itemId1]
      );
      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [4, 'Good product!', userId, itemId2]
      );

      const response = await request(app)
        .get(`/api/user/${userId}/reviews?page=1&limit=10`)
        .expect(200);

      expect(response.body.reviews).toHaveLength(2);
      expect(response.body.pagination.currentPage).toBe(1);
      expect(response.body.pagination.totalReviews).toBe(2);
      expect(response.body.pagination.totalPages).toBe(1);
      expect(response.body.pagination.hasNextPage).toBe(false);
      expect(response.body.pagination.hasPrevPage).toBe(false);
    });

    test('should return empty array for user with no reviews', async () => {
      const userId = uuidv4();

      const response = await request(app)
        .get(`/api/user/${userId}/reviews`)
        .expect(200);

      expect(response.body.reviews).toHaveLength(0);
      expect(response.body.pagination.totalReviews).toBe(0);
    });

    test('should reject invalid user ID format', async () => {
      const response = await request(app)
        .get('/api/user/invalid-uuid/reviews')
        .expect(400);

      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should limit results when limit exceeds maximum', async () => {
      const userId = uuidv4();

      const response = await request(app)
        .get(`/api/user/${userId}/reviews?limit=150`)
        .expect(400);

      expect(response.body.error).toBe('Limit cannot exceed 100 reviews');
    });
  });

  describe('GET /api/item/:itemId/reviews', () => {
    test('should get item reviews with average rating', async () => {
      const itemId = uuidv4();
      const userId1 = uuidv4();
      const userId2 = uuidv4();

      // Create reviews with different ratings
      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [5, 'Excellent!', userId1, itemId]
      );
      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [3, 'Average product', userId2, itemId]
      );

      const response = await request(app)
        .get(`/api/item/${itemId}/reviews`)
        .expect(200);

      expect(response.body.reviews).toHaveLength(2);
      expect(response.body.averageRating).toBe(4); 
      expect(response.body.pagination.totalReviews).toBe(2);
    });

    test('should sort reviews by rating (highest first)', async () => {
      const itemId = uuidv4();
      const userId1 = uuidv4();
      const userId2 = uuidv4();
      const userId3 = uuidv4();

      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [3, 'Average', userId1, itemId]
      );
      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [5, 'Excellent', userId2, itemId]
      );
      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [1, 'Poor', userId3, itemId]
      );

      const response = await request(app)
        .get(`/api/item/${itemId}/reviews?sort=rating_high`)
        .expect(200);

      expect(response.body.reviews).toHaveLength(3);
      expect(response.body.reviews[0].rating).toBe(5);
      expect(response.body.reviews[1].rating).toBe(3);
      expect(response.body.reviews[2].rating).toBe(1);
    });

    test('should sort reviews by rating (lowest first)', async () => {
      const itemId = uuidv4();
      const userId1 = uuidv4();
      const userId2 = uuidv4();

      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [5, 'Excellent', userId1, itemId]
      );
      await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
        [2, 'Poor', userId2, itemId]
      );

      const response = await request(app)
        .get(`/api/item/${itemId}/reviews?sort=rating_low`)
        .expect(200);

      expect(response.body.reviews[0].rating).toBe(2);
      expect(response.body.reviews[1].rating).toBe(5);
    });

    test('should return null average rating for item with no reviews', async () => {
      const itemId = uuidv4();

      const response = await request(app)
        .get(`/api/item/${itemId}/reviews`)
        .expect(200);

      expect(response.body.reviews).toHaveLength(0);
      expect(response.body.averageRating).toBeNull();
    });

    test('should reject invalid item ID format', async () => {
      const response = await request(app)
        .get('/api/item/invalid-uuid/reviews')
        .expect(400);

      expect(response.body.error).toBe('Invalid item ID format');
    });
  });

  describe('DELETE /api/reviews/:reviewId', () => {
    test('should delete existing review successfully', async () => {
      const userId = uuidv4();
      const itemId = uuidv4();

      const createResult = await testPool.query(
        'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4) RETURNING id',
        [5, 'Great product!', userId, itemId]
      );
      const reviewId = createResult.rows[0].id;

      const response = await request(app)
        .delete(`/api/reviews/${reviewId}`)
        .expect(200);

      expect(response.body.message).toBe('Review deleted successfully');

      const checkResult = await testPool.query(
        'SELECT * FROM reviews WHERE id = $1',
        [reviewId]
      );
      expect(checkResult.rows).toHaveLength(0);
    });

    test('should return 404 for non-existent review', async () => {
      const nonExistentId = uuidv4();

      const response = await request(app)
        .delete(`/api/reviews/${nonExistentId}`)
        .expect(404);

      expect(response.body.error).toBe('Review not found');
    });

    test('should reject invalid review ID format', async () => {
      const response = await request(app)
        .delete('/api/reviews/invalid-uuid')
        .expect(400);

      expect(response.body.error).toBe('Invalid review ID format');
    });
  });

  describe('Pagination Tests', () => {
    test('should handle pagination correctly for user reviews', async () => {
      const userId = uuidv4();

      for (let i = 0; i < 5; i++) {
        await testPool.query(
          'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
          [5, `Comment ${i}`, userId, uuidv4()]
        );
      }

      const page1Response = await request(app)
        .get(`/api/user/${userId}/reviews?page=1&limit=3`)
        .expect(200);

      expect(page1Response.body.reviews).toHaveLength(3);
      expect(page1Response.body.pagination.currentPage).toBe(1);
      expect(page1Response.body.pagination.totalPages).toBe(2);
      expect(page1Response.body.pagination.hasNextPage).toBe(true);
      expect(page1Response.body.pagination.hasPrevPage).toBe(false);

      // Test second page
      const page2Response = await request(app)
        .get(`/api/user/${userId}/reviews?page=2&limit=3`)
        .expect(200);

      expect(page2Response.body.reviews).toHaveLength(2);
      expect(page2Response.body.pagination.currentPage).toBe(2);
      expect(page2Response.body.pagination.totalPages).toBe(2);
      expect(page2Response.body.pagination.hasNextPage).toBe(false);
      expect(page2Response.body.pagination.hasPrevPage).toBe(true);
    });

    test('should handle pagination correctly for item reviews', async () => {
      const itemId = uuidv4();

      for (let i = 0; i < 4; i++) {
        await testPool.query(
          'INSERT INTO reviews (rating, comment, user_id, item_id) VALUES ($1, $2, $3, $4)',
          [4, `Comment ${i}`, uuidv4(), itemId]
        );
      }

      const response = await request(app)
        .get(`/api/item/${itemId}/reviews?page=1&limit=2`)
        .expect(200);

      expect(response.body.reviews).toHaveLength(2);
      expect(response.body.pagination.totalReviews).toBe(4);
      expect(response.body.pagination.totalPages).toBe(2);
      expect(response.body.pagination.hasNextPage).toBe(true);
    });
  });

  describe('Health Check', () => {
    test('should return health status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body.status).toBe('OK');
      expect(response.body).toHaveProperty('timestamp');
    });
  });
});

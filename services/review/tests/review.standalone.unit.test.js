const request = require('supertest');
const { v4: uuidv4 } = require('uuid');

const mockQuery = jest.fn();
const mockConnect = jest.fn();
const mockRelease = jest.fn();
const mockEnd = jest.fn();
const mockClient = {
  query: mockQuery,
  release: mockRelease
};

jest.doMock('pg', () => ({
  Pool: jest.fn(() => ({
    query: mockQuery,
    connect: jest.fn(() => Promise.resolve(mockClient)),
    end: mockEnd
  }))
}));

jest.doMock('uuid', () => ({
  validate: jest.fn((uuid) => {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid);
  }),
  v4: jest.requireActual('uuid').v4
}));

const { app, setPool, createPool } = require('../app');

describe('Review Unit Tests (Isolated)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });
    mockConnect.mockResolvedValue(mockClient);
  });

  describe('Input Validation', () => {
    test('should reject invalid UUID formats', async () => {
      const response = await request(app)
        .get('/api/user/invalid-uuid/reviews');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should accept valid UUID formats', async () => {
      const validUuid = uuidv4();
      mockQuery
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ count: '0' }] });

      const response = await request(app)
        .get(`/api/user/${validUuid}/reviews`);

      expect(response.status).toBe(200);
      expect(mockQuery).toHaveBeenCalled();
    });

    test('should validate rating range in review creation', async () => {
      const reviewData = {
        rating: 6,
        comment: 'Great product!',
        user_id: uuidv4(),
        item_id: uuidv4()
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Rating must be between 0 and 5');
    });

    test('should validate comment length in review creation', async () => {
      const longComment = 'a'.repeat(501);
      const reviewData = {
        rating: 5,
        comment: longComment,
        user_id: uuidv4(),
        item_id: uuidv4()
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Comment cannot exceed 500 characters');
    });

    test('should validate required fields in review creation', async () => {
      const incompleteData = {
        rating: 5,
        comment: 'Great product!'
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(incompleteData);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('User ID is required');
    });

    test('should validate pagination limits', async () => {
      const userId = uuidv4();

      const response = await request(app)
        .get(`/api/user/${userId}/reviews?limit=150`);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Limit cannot exceed 100 reviews');
    });
  });

  describe('Database Interaction Mocking', () => {
    test('should handle successful review creation', async () => {
      const reviewData = {
        rating: 5,
        comment: 'Great product!',
        user_id: uuidv4(),
        item_id: uuidv4()
      };

      const mockReviewResult = {
        id: uuidv4(),
        ...reviewData,
        created_at: new Date().toISOString()
      };

      mockQuery
        .mockResolvedValueOnce()
        .mockResolvedValueOnce({ rowCount: 0 }) 
        .mockResolvedValueOnce({ rows: [mockReviewResult] })
        .mockResolvedValueOnce(); 

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData);

      expect(response.status).toBe(201);
      expect(response.body.message).toBe('Review created successfully');
      expect(response.body.review).toEqual(mockReviewResult);
    });

    test('should handle duplicate review prevention', async () => {
      const reviewData = {
        rating: 5,
        comment: 'Great product!',
        user_id: uuidv4(),
        item_id: uuidv4()
      };

      mockQuery
        .mockResolvedValueOnce() 
        .mockResolvedValueOnce({ rowCount: 1 });

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('User has already reviewed this item');
      expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
    });

    test('should handle successful review deletion', async () => {
      const reviewId = uuidv4();

      mockQuery
        .mockResolvedValueOnce() 
        .mockResolvedValueOnce({ rowCount: 1 })
        .mockResolvedValueOnce() 
        .mockResolvedValueOnce(); 

      const response = await request(app)
        .delete(`/api/reviews/${reviewId}`);

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Review deleted successfully');
    });

    test('should handle review not found in deletion', async () => {
      const reviewId = uuidv4();

      mockQuery
        .mockResolvedValueOnce() 
        .mockResolvedValueOnce({ rowCount: 0 });

      const response = await request(app)
        .delete(`/api/reviews/${reviewId}`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Review not found');
      expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
    });

    test('should handle user reviews retrieval', async () => {
      const userId = uuidv4();
      const mockReviews = [
        {
          id: uuidv4(),
          rating: 5,
          comment: 'Great!',
          user_id: userId,
          item_id: uuidv4(),
          created_at: new Date().toISOString()
        }
      ];

      mockQuery
        .mockResolvedValueOnce({ rows: mockReviews })
        .mockResolvedValueOnce({ rows: [{ count: '1' }] });

      const response = await request(app)
        .get(`/api/user/${userId}/reviews`);

      expect(response.status).toBe(200);
      expect(response.body.reviews).toEqual(mockReviews);
      expect(response.body.pagination.totalReviews).toBe(1);
    });

    test('should handle item reviews retrieval with average rating', async () => {
      const itemId = uuidv4();
      const mockReviews = [
        {
          id: uuidv4(),
          rating: 5,
          comment: 'Excellent!',
          user_id: uuidv4(),
          item_id: itemId,
          created_at: new Date().toISOString()
        }
      ];

      mockQuery
        .mockResolvedValueOnce({ rows: mockReviews })
        .mockResolvedValueOnce({ rows: [{ count: '1' }] })
        .mockResolvedValueOnce({ rows: [{ average_rating: '4.5' }] });

      const response = await request(app)
        .get(`/api/item/${itemId}/reviews`);

      expect(response.status).toBe(200);
      expect(response.body.reviews).toEqual(mockReviews);
      expect(response.body.averageRating).toBe(4.5);
      expect(response.body.pagination.totalReviews).toBe(1);
    });
  });

  describe('Error Handling', () => {
    test('should handle database connection errors', async () => {
      const userId = uuidv4();
      const error = new Error('Database connection failed');
      mockQuery.mockRejectedValue(error);

      const response = await request(app)
        .get(`/api/user/${userId}/reviews`);

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('An internal server error occurred');
    });

    test('should handle transaction rollback on database errors', async () => {
      const reviewData = {
        rating: 5,
        comment: 'Great product!',
        user_id: uuidv4(),
        item_id: uuidv4()
      };

      const error = new Error('Database error');
      mockQuery
        .mockResolvedValueOnce() 
        .mockResolvedValueOnce({ rowCount: 0 }) 
        .mockRejectedValue(error); 

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData);

      expect(response.status).toBe(500);
      expect(mockQuery).toHaveBeenCalledWith('ROLLBACK');
      expect(mockRelease).toHaveBeenCalled();
    });
  });

  describe('HTTP Routes and Methods', () => {
    test('should handle health check endpoint', async () => {
      const response = await request(app)
        .get('/health');

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('OK');
      expect(response.body).toHaveProperty('timestamp');
    });

    test('should handle non-existent routes', async () => {
      const response = await request(app)
        .get('/api/nonexistent');

      expect(response.status).toBe(404);
    });
  });

  describe('Business Logic', () => {
    test('should calculate pagination correctly', async () => {
      const userId = uuidv4();
      
      mockQuery
        .mockResolvedValueOnce({ rows: Array(10).fill({ id: uuidv4() }) })
        .mockResolvedValueOnce({ rows: [{ count: '25' }] });

      const response = await request(app)
        .get(`/api/user/${userId}/reviews?page=3&limit=10`);

      expect(response.status).toBe(200);
      expect(response.body.pagination.currentPage).toBe(3);
      expect(response.body.pagination.totalPages).toBe(3); 
      expect(response.body.pagination.totalReviews).toBe(25);
      expect(response.body.pagination.hasNextPage).toBe(false);
      expect(response.body.pagination.hasPrevPage).toBe(true);
    });

    test('should handle null average rating correctly', async () => {
      const itemId = uuidv4();
      
      mockQuery
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ count: '0' }] })
        .mockResolvedValueOnce({ rows: [{ average_rating: null }] });

      const response = await request(app)
        .get(`/api/item/${itemId}/reviews`);

      expect(response.status).toBe(200);
      expect(response.body.averageRating).toBeNull();
    });
  });
});

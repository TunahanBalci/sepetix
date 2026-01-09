const { Pool } = require('pg');
const { v4: uuidv4 } = require('uuid');
const request = require('supertest');

jest.mock('pg', () => {
  const mockQuery = jest.fn();
  const mockConnect = jest.fn();
  const mockRelease = jest.fn();
  const mockEnd = jest.fn();

  return {
    Pool: jest.fn(() => ({
      query: mockQuery,
      connect: jest.fn(() => ({
        query: mockQuery,
        release: mockRelease
      })),
      end: mockEnd
    }))
  };
});

const { app, setPool, createPool } = require('../app');

describe('Review Unit Tests', () => {
  let mockPool;
  let mockClient;

  beforeEach(() => {
    jest.clearAllMocks();
    
    mockPool = {
      query: jest.fn(),
      connect: jest.fn(),
      end: jest.fn()
    };

    mockClient = {
      query: jest.fn(),
      release: jest.fn()
    };

    mockPool.connect.mockResolvedValue(mockClient);
    setPool(mockPool);
  });

  describe('createPool function', () => {
    test('should create pool with default config when no config provided', () => {
      const originalEnv = process.env;
      process.env = {
        ...originalEnv,
        PG_USER: 'test_user',
        PG_HOST: 'test_host',
        PG_DATABASE: 'test_db',
        PG_PASSWORD: 'test_pass',
        PG_PORT: '5432'
      };

      createPool();
      
      expect(Pool).toHaveBeenCalledWith({
        user: 'test_user',
        host: 'test_host',
        database: 'test_db',
        password: 'test_pass',
        port: '5432'
      });

      process.env = originalEnv;
    });

    test('should create pool with provided config', () => {
      const customConfig = {
        user: 'custom_user',
        host: 'custom_host',
        database: 'custom_db',
        password: 'custom_pass',
        port: 5433
      };

      createPool(customConfig);
      
      expect(Pool).toHaveBeenCalledWith(customConfig);
    });
  });

  describe('Database Query Error Handling', () => {
    test('should handle database connection errors gracefully', async () => {
      const error = new Error('Connection failed');
      mockPool.query.mockRejectedValue(error);

      const userId = uuidv4();
      const response = await request(app)
        .get(`/api/user/${userId}/reviews`);

      expect(response.status).toBe(500);
      expect(response.body.error).toBe('An internal server error occurred');
    });

    test('should handle transaction rollback on review creation error', async () => {
      const error = new Error('Database error');
      mockClient.query
        .mockResolvedValueOnce() 
        .mockResolvedValueOnce({ rowCount: 0 }) 
        .mockRejectedValue(error); 

      const reviewData = {
        rating: 5,
        comment: 'Great product!',
        user_id: uuidv4(),
        item_id: uuidv4()
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData);

      expect(response.status).toBe(500);
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
      expect(mockClient.release).toHaveBeenCalled();
    });

    test('should handle transaction rollback on review deletion error', async () => {
      const reviewId = uuidv4();
      const error = new Error('Database error');
      
      mockClient.query
        .mockResolvedValueOnce()
        .mockResolvedValueOnce({ rowCount: 1 }) 
        .mockRejectedValue(error); 

      const response = await request(app)
        .delete(`/api/reviews/${reviewId}`);

      expect(response.status).toBe(500);
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
      expect(mockClient.release).toHaveBeenCalled();
    });
  });

  describe('Input Validation Unit Tests', () => {
    test('should validate UUID format correctly', async () => {
      const invalidUUIDs = [
        'invalid-uuid',
        '123',
        'not-a-uuid',
        '',
        null,
        undefined
      ];

      for (const invalidUUID of invalidUUIDs) {
        const response = await request(app)
          .get(`/api/user/${invalidUUID}/reviews`);
        
        expect(response.status).toBe(400);
        expect(response.body.error).toBe('Invalid user ID format');
      }
    });

    test('should validate rating range correctly', async () => {
      const invalidRatings = [-1, 6, 10, -5];

      for (const rating of invalidRatings) {
        const reviewData = {
          rating,
          comment: 'Test comment',
          user_id: uuidv4(),
          item_id: uuidv4()
        };

        const response = await request(app)
          .post('/api/reviews')
          .send(reviewData);

        expect(response.status).toBe(400);
        expect(response.body.error).toBe('Rating must be between 0 and 5');
      }
    });

    test('should validate comment length correctly', async () => {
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

    test('should validate required fields', async () => {
      const testCases = [
        { data: { comment: 'test', user_id: uuidv4(), item_id: uuidv4() }, error: 'Rating is required' },
        { data: { rating: 5, user_id: uuidv4(), item_id: uuidv4() }, error: 'Comment is required' },
        { data: { rating: 5, comment: 'test', item_id: uuidv4() }, error: 'User ID is required' },
        { data: { rating: 5, comment: 'test', user_id: uuidv4() }, error: 'Item ID is required' }
      ];

      for (const testCase of testCases) {
        const response = await request(app)
          .post('/api/reviews')
          .send(testCase.data);

        expect(response.status).toBe(400);
        expect(response.body.error).toBe(testCase.error);
      }
    });

    test('should validate pagination limits', async () => {
      const userId = uuidv4();

      const response1 = await request(app)
        .get(`/api/user/${userId}/reviews?limit=150`);

      expect(response1.status).toBe(400);
      expect(response1.body.error).toBe('Limit cannot exceed 100 reviews');

      mockPool.query.mockResolvedValueOnce({ rows: [] })
                   .mockResolvedValueOnce({ rows: [{ count: '0' }] });

      const response2 = await request(app)
        .get(`/api/user/${userId}/reviews?limit=50`);

      expect(response2.status).toBe(200);
    });
  });

  describe('Business Logic Unit Tests', () => {
    test('should prevent duplicate reviews correctly', async () => {
      const userId = uuidv4();
      const itemId = uuidv4();

      mockClient.query
        .mockResolvedValueOnce() 
        .mockResolvedValueOnce({ rowCount: 1 });

      const reviewData = {
        rating: 5,
        comment: 'Great product!',
        user_id: userId,
        item_id: itemId
      };

      const response = await request(app)
        .post('/api/reviews')
        .send(reviewData);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('User has already reviewed this item');
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
    });

    test('should calculate pagination correctly', async () => {
      const userId = uuidv4();
      
      mockPool.query
        .mockResolvedValueOnce({ rows: Array(10).fill({}) }) // 10 reviews returned
        .mockResolvedValueOnce({ rows: [{ count: '25' }] }); 

      const response = await request(app)
        .get(`/api/user/${userId}/reviews?page=2&limit=10`);

      expect(response.status).toBe(200);
      expect(response.body.pagination.currentPage).toBe(2);
      expect(response.body.pagination.totalPages).toBe(3); 
      expect(response.body.pagination.hasNextPage).toBe(true);
      expect(response.body.pagination.hasPrevPage).toBe(true);
    });

    test('should handle sorting options correctly', async () => {
      const itemId = uuidv4();
      
      mockPool.query
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ count: '0' }] })
        .mockResolvedValueOnce({ rows: [{ average_rating: null }] });

      // Test different sort options
      const sortOptions = ['newest', 'oldest', 'rating_high', 'rating_low'];
      
      for (const sort of sortOptions) {
        await request(app)
          .get(`/api/item/${itemId}/reviews?sort=${sort}`);
        
        expect(mockPool.query).toHaveBeenCalled();
      }
    });

    test('should calculate average rating correctly with null handling', async () => {
      const itemId = uuidv4();
      
      mockPool.query
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ count: '0' }] })
        .mockResolvedValueOnce({ rows: [{ average_rating: null }] });

      const response = await request(app)
        .get(`/api/item/${itemId}/reviews`);

      expect(response.status).toBe(200);
      expect(response.body.averageRating).toBeNull();
    });
  });

  describe('HTTP Method and Route Validation', () => {
    test('should handle unsupported HTTP methods', async () => {
      const userId = uuidv4();
      
      const response = await request(app)
        .put(`/api/user/${userId}/reviews`);

      expect(response.status).toBe(404);
    });

    test('should handle non-existent routes', async () => {
      const response = await request(app)
        .get('/api/nonexistent');

      expect(response.status).toBe(404);
    });
  });
});


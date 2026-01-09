const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { getTestPool } = require('./setup');

describe('Cart Microservice - Basic Tests', () => {
  let testUserId;
  let testItemId;

  beforeEach(async () => {
    setPool(getTestPool());
    testUserId = uuidv4();
    testItemId = uuidv4();
  });

  describe('Basic Functionality', () => {
    test('health check should work', async () => {
      const response = await request(app).get('/health');
      expect(response.status).toBe(200);
      expect(response.body.status).toBe('OK');
    });

    test('should add item to cart', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 1
        });

      expect(response.status).toBe(201);
      expect(response.body.message).toBe('Item added to cart');
    });

    test('should get cart items', async () => {
      // Add item first
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 2
        });

      const response = await request(app).get(`/api/cart/${testUserId}`);
      
      expect(response.status).toBe(200);
      expect(response.body.total_items).toBe(1);
      expect(response.body.cart_items[0].quantity).toBe(2);
    });

    test('should update item quantity', async () => {
      // Add item first
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 1
        });

      const response = await request(app)
        .put(`/api/cart/${testUserId}/items/${testItemId}`)
        .send({
          quantity: 3
        });

      expect(response.status).toBe(200);
      expect(response.body.cart_item.quantity).toBe(3);
    });

    test('should remove item from cart', async () => {
      // Add item first
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 1
        });

      const response = await request(app)
        .delete(`/api/cart/${testUserId}/items/${testItemId}`);

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Item removed from cart');
    });

    test('should checkout cart', async () => {
      // Add items first
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 2
        });

      const response = await request(app)
        .post(`/api/cart/${testUserId}/checkout`);

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Cart checkout successful');
      expect(response.body.items[0].item_id).toBe(testItemId);
      expect(response.body.items[0].quantity).toBe(2);
    });
  });

  describe('Error Cases', () => {
    test('should return 400 for invalid user ID', async () => {
      const response = await request(app)
        .post('/api/cart/invalid/items')
        .send({
          item_id: testItemId,
          quantity: 1
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should return 400 for missing item_id', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          quantity: 1
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Valid item ID is required');
    });

    test('should return 404 for checkout empty cart', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/checkout`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Cart not found');
    });
  });
});

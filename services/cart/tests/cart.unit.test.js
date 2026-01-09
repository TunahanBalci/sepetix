const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { getTestPool } = require('./setup');

describe('Cart Microservice - Unit Tests', () => {
  let testUserId;
  let testItemId;

  beforeEach(async () => {
    setPool(getTestPool());
    testUserId = uuidv4();
    testItemId = uuidv4();
  });

  describe('Health Check', () => {
    test('should return health status', async () => {
      const response = await request(app).get('/health');
      
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('status', 'OK');
      expect(response.body).toHaveProperty('timestamp');
    });
  });

  describe('POST /api/cart/:userId/items - Add Item to Cart', () => {
    test('should add new item to cart', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 2
        });

      expect(response.status).toBe(201);
      expect(response.body.message).toBe('Item added to cart');
      expect(response.body.cart_item).toHaveProperty('id');
      expect(response.body.cart_item.item_id).toBe(testItemId);
      expect(response.body.cart_item.quantity).toBe(2);
    });

    test('should update quantity if item already exists in cart', async () => {
      // Add item first
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 2
        });

      // Add same item again
      const response = await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 3
        });

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Item quantity updated in cart');
      expect(response.body.cart_item.quantity).toBe(5); // 2 + 3
    });

    test('should default quantity to 1 if not provided', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId
        });

      expect(response.status).toBe(201);
      expect(response.body.cart_item.quantity).toBe(1);
    });

    test('should return 400 for invalid user ID', async () => {
      const response = await request(app)
        .post('/api/cart/invalid-uuid/items')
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

    test('should return 400 for invalid item_id', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: 'invalid-uuid',
          quantity: 1
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Valid item ID is required');
    });

    test('should return 400 for zero quantity', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 0
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Quantity must be a positive integer');
    });

    test('should return 400 for negative quantity', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: -1
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Quantity must be a positive integer');
    });

    test('should return 400 for non-integer quantity', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 1.5
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Quantity must be a positive integer');
    });
  });

  describe('DELETE /api/cart/:userId/items/:itemId - Remove Item from Cart', () => {
    test('should remove item from cart', async () => {
      // Add item first
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 2
        });

      // Remove item
      const response = await request(app)
        .delete(`/api/cart/${testUserId}/items/${testItemId}`);

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Item removed from cart');
    });

    test('should return 404 if cart not found', async () => {
      const response = await request(app)
        .delete(`/api/cart/${testUserId}/items/${testItemId}`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Cart not found');
    });

    test('should return 404 if item not found in cart', async () => {
      // Create cart with different item
      const differentItemId = uuidv4();
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: differentItemId,
          quantity: 1
        });

      // Try to remove non-existent item
      const response = await request(app)
        .delete(`/api/cart/${testUserId}/items/${testItemId}`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Item not found in cart');
    });

    test('should return 400 for invalid user ID', async () => {
      const response = await request(app)
        .delete(`/api/cart/invalid-uuid/items/${testItemId}`);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should return 400 for invalid item ID', async () => {
      const response = await request(app)
        .delete(`/api/cart/${testUserId}/items/invalid-uuid`);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid item ID format');
    });
  });

  describe('PUT /api/cart/:userId/items/:itemId - Update Item Quantity', () => {
    test('should update item quantity in cart', async () => {
      // Add item first
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 2
        });

      // Update quantity
      const response = await request(app)
        .put(`/api/cart/${testUserId}/items/${testItemId}`)
        .send({
          quantity: 5
        });

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Item quantity updated');
      expect(response.body.cart_item.quantity).toBe(5);
    });

    test('should return 404 if cart not found', async () => {
      const response = await request(app)
        .put(`/api/cart/${testUserId}/items/${testItemId}`)
        .send({
          quantity: 5
        });

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Cart not found');
    });

    test('should return 404 if item not found in cart', async () => {
      // Create cart with different item
      const differentItemId = uuidv4();
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: differentItemId,
          quantity: 1
        });

      // Try to update non-existent item
      const response = await request(app)
        .put(`/api/cart/${testUserId}/items/${testItemId}`)
        .send({
          quantity: 5
        });

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Item not found in cart');
    });

    test('should return 400 for invalid user ID', async () => {
      const response = await request(app)
        .put(`/api/cart/invalid-uuid/items/${testItemId}`)
        .send({
          quantity: 5
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid user ID format');
    });

    test('should return 400 for invalid item ID', async () => {
      const response = await request(app)
        .put(`/api/cart/${testUserId}/items/invalid-uuid`)
        .send({
          quantity: 5
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid item ID format');
    });

    test('should return 400 for zero quantity', async () => {
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 2
        });

      const response = await request(app)
        .put(`/api/cart/${testUserId}/items/${testItemId}`)
        .send({
          quantity: 0
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Quantity must be a positive integer');
    });

    test('should return 400 for missing quantity', async () => {
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 2
        });

      const response = await request(app)
        .put(`/api/cart/${testUserId}/items/${testItemId}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Quantity must be a positive integer');
    });
  });

  describe('GET /api/cart/:userId - Get Cart Items', () => {
    test('should return empty cart for new user', async () => {
      const response = await request(app)
        .get(`/api/cart/${testUserId}`);

      expect(response.status).toBe(200);
      expect(response.body.cart_items).toEqual([]);
      expect(response.body.total_items).toBe(0);
    });

    test('should return cart items for user with items', async () => {
      const item1Id = uuidv4();
      const item2Id = uuidv4();

      // Add items to cart
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: item1Id,
          quantity: 2
        });

      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: item2Id,
          quantity: 1
        });

      const response = await request(app)
        .get(`/api/cart/${testUserId}`);

      expect(response.status).toBe(200);
      expect(response.body.total_items).toBe(2);
      expect(response.body.cart_items).toHaveLength(2);
      
      const items = response.body.cart_items;
      expect(items.some(item => item.item_id === item1Id && item.quantity === 2)).toBe(true);
      expect(items.some(item => item.item_id === item2Id && item.quantity === 1)).toBe(true);
    });

    test('should return 400 for invalid user ID', async () => {
      const response = await request(app)
        .get('/api/cart/invalid-uuid');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid user ID format');
    });
  });

  describe('POST /api/cart/:userId/checkout - Checkout Cart', () => {
    test('should checkout cart and clear items', async () => {
      const item1Id = uuidv4();
      const item2Id = uuidv4();

      // Add items to cart
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: item1Id,
          quantity: 2
        });

      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: item2Id,
          quantity: 3
        });

      // Checkout
      const response = await request(app)
        .post(`/api/cart/${testUserId}/checkout`);

      expect(response.status).toBe(200);
      expect(response.body.message).toBe('Cart checkout successful');
      expect(response.body.total_items).toBe(2);
      expect(response.body.items).toHaveLength(2);

      const items = response.body.items;
      expect(items.some(item => item.item_id === item1Id && item.quantity === 2)).toBe(true);
      expect(items.some(item => item.item_id === item2Id && item.quantity === 3)).toBe(true);

      // Verify cart is empty after checkout
      const cartResponse = await request(app)
        .get(`/api/cart/${testUserId}`);
      expect(cartResponse.body.total_items).toBe(0);
    });

    test('should return 404 if cart not found', async () => {
      const response = await request(app)
        .post(`/api/cart/${testUserId}/checkout`);

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Cart not found');
    });

    test('should return 400 if cart is empty', async () => {
      // Create empty cart by adding and removing item
      await request(app)
        .post(`/api/cart/${testUserId}/items`)
        .send({
          item_id: testItemId,
          quantity: 1
        });

      await request(app)
        .delete(`/api/cart/${testUserId}/items/${testItemId}`);

      const response = await request(app)
        .post(`/api/cart/${testUserId}/checkout`);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Cart is empty');
    });

    test('should return 400 for invalid user ID', async () => {
      const response = await request(app)
        .post('/api/cart/invalid-uuid/checkout');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid user ID format');
    });
  });
});

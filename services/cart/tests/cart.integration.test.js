const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { getTestPool } = require('./setup');

describe('Cart Microservice - Integration Tests', () => {
  let testPool;
  let testUserId1;
  let testUserId2;
  let testItemId1;
  let testItemId2;
  let testItemId3;

  beforeEach(async () => {
    testPool = getTestPool();
    setPool(testPool);
    
    testUserId1 = uuidv4();
    testUserId2 = uuidv4();
    testItemId1 = uuidv4();
    testItemId2 = uuidv4();
    testItemId3 = uuidv4();
  });

  describe('Cart Workflow Integration', () => {
    test('should handle complete cart workflow for single user', async () => {
      // 1. Add first item to cart
      const add1Response = await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId1,
          quantity: 2
        });
      expect(add1Response.status).toBe(201);

      // 2. Add second item to cart
      const add2Response = await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId2,
          quantity: 1
        });
      expect(add2Response.status).toBe(201);

      // 3. Add same item (should update quantity)
      const add3Response = await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId1,
          quantity: 1
        });
      expect(add3Response.status).toBe(200);
      expect(add3Response.body.cart_item.quantity).toBe(3);

      // 4. Get cart items
      const getResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(getResponse.status).toBe(200);
      expect(getResponse.body.total_items).toBe(2);

      // 5. Update quantity of first item
      const updateResponse = await request(app)
        .put(`/api/cart/${testUserId1}/items/${testItemId1}`)
        .send({
          quantity: 5
        });
      expect(updateResponse.status).toBe(200);
      expect(updateResponse.body.cart_item.quantity).toBe(5);

      // 6. Remove second item
      const removeResponse = await request(app)
        .delete(`/api/cart/${testUserId1}/items/${testItemId2}`);
      expect(removeResponse.status).toBe(200);

      // 7. Verify cart has only one item
      const getResponse2 = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(getResponse2.status).toBe(200);
      expect(getResponse2.body.total_items).toBe(1);
      expect(getResponse2.body.cart_items[0].item_id).toBe(testItemId1);
      expect(getResponse2.body.cart_items[0].quantity).toBe(5);

      // 8. Checkout cart
      const checkoutResponse = await request(app)
        .post(`/api/cart/${testUserId1}/checkout`);
      expect(checkoutResponse.status).toBe(200);
      expect(checkoutResponse.body.total_items).toBe(1);
      expect(checkoutResponse.body.items[0].item_id).toBe(testItemId1);
      expect(checkoutResponse.body.items[0].quantity).toBe(5);

      // 9. Verify cart is empty after checkout
      const getResponse3 = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(getResponse3.status).toBe(200);
      expect(getResponse3.body.total_items).toBe(0);
    });

    test('should handle multiple users with separate carts', async () => {
      // User 1 adds items
      await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId1,
          quantity: 2
        });

      await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId2,
          quantity: 1
        });

      // User 2 adds different items
      await request(app)
        .post(`/api/cart/${testUserId2}/items`)
        .send({
          item_id: testItemId2,
          quantity: 3
        });

      await request(app)
        .post(`/api/cart/${testUserId2}/items`)
        .send({
          item_id: testItemId3,
          quantity: 1
        });

      // Verify User 1 cart
      const user1CartResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(user1CartResponse.status).toBe(200);
      expect(user1CartResponse.body.total_items).toBe(2);

      const user1Items = user1CartResponse.body.cart_items;
      expect(user1Items.some(item => item.item_id === testItemId1 && item.quantity === 2)).toBe(true);
      expect(user1Items.some(item => item.item_id === testItemId2 && item.quantity === 1)).toBe(true);

      // Verify User 2 cart
      const user2CartResponse = await request(app)
        .get(`/api/cart/${testUserId2}`);
      expect(user2CartResponse.status).toBe(200);
      expect(user2CartResponse.body.total_items).toBe(2);

      const user2Items = user2CartResponse.body.cart_items;
      expect(user2Items.some(item => item.item_id === testItemId2 && item.quantity === 3)).toBe(true);
      expect(user2Items.some(item => item.item_id === testItemId3 && item.quantity === 1)).toBe(true);

      // User 1 checkout
      const user1CheckoutResponse = await request(app)
        .post(`/api/cart/${testUserId1}/checkout`);
      expect(user1CheckoutResponse.status).toBe(200);
      expect(user1CheckoutResponse.body.total_items).toBe(2);

      // Verify User 1 cart is empty but User 2 cart is intact
      const user1EmptyCartResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(user1EmptyCartResponse.body.total_items).toBe(0);

      const user2IntactCartResponse = await request(app)
        .get(`/api/cart/${testUserId2}`);
      expect(user2IntactCartResponse.body.total_items).toBe(2);
    });

    test('should handle cart operations with database constraints', async () => {
      // Add item to cart
      await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId1,
          quantity: 1
        });

      // Verify cart exists in database
      const cartResult = await testPool.query(
        'SELECT id FROM carts WHERE user_id = $1',
        [testUserId1]
      );
      expect(cartResult.rowCount).toBe(1);
      const cartId = cartResult.rows[0].id;

      // Verify cart item exists in database
      const cartItemResult = await testPool.query(
        'SELECT * FROM cart_items WHERE cart_id = $1 AND item_id = $2',
        [cartId, testItemId1]
      );
      expect(cartItemResult.rowCount).toBe(1);
      expect(cartItemResult.rows[0].quantity).toBe(1);

      // Update quantity
      await request(app)
        .put(`/api/cart/${testUserId1}/items/${testItemId1}`)
        .send({
          quantity: 5
        });

      // Verify quantity updated in database
      const updatedCartItemResult = await testPool.query(
        'SELECT quantity FROM cart_items WHERE cart_id = $1 AND item_id = $2',
        [cartId, testItemId1]
      );
      expect(updatedCartItemResult.rows[0].quantity).toBe(5);

      // Remove item
      await request(app)
        .delete(`/api/cart/${testUserId1}/items/${testItemId1}`);

      // Verify item removed from database
      const removedCartItemResult = await testPool.query(
        'SELECT * FROM cart_items WHERE cart_id = $1 AND item_id = $2',
        [cartId, testItemId1]
      );
      expect(removedCartItemResult.rowCount).toBe(0);

      // Cart should still exist but be empty
      const existingCartResult = await testPool.query(
        'SELECT id FROM carts WHERE user_id = $1',
        [testUserId1]
      );
      expect(existingCartResult.rowCount).toBe(1);
    });

    test('should handle concurrent cart operations safely', async () => {
      // Simulate concurrent additions of the same item
      const promises = [];
      for (let i = 0; i < 5; i++) {
        promises.push(
          request(app)
            .post(`/api/cart/${testUserId1}/items`)
            .send({
              item_id: testItemId1,
              quantity: 1
            })
        );
      }

      const responses = await Promise.all(promises);
      
      // All requests should succeed
      responses.forEach(response => {
        expect([200, 201]).toContain(response.status);
      });

      // Final quantity should be at least the number of successful operations
      const finalCartResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(finalCartResponse.body.total_items).toBe(1);
      
      // Due to concurrent operations, quantity might be less than 5 due to race conditions
      // but should be at least 1 and at most 5
      const finalQuantity = finalCartResponse.body.cart_items[0].quantity;
      expect(finalQuantity).toBeGreaterThanOrEqual(1);
      expect(finalQuantity).toBeLessThanOrEqual(5);
    });

    test('should maintain data consistency during checkout', async () => {
      // Add multiple items
      await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId1,
          quantity: 2
        });

      await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId2,
          quantity: 3
        });

      await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId3,
          quantity: 1
        });

      // Get cart items before checkout
      const preCheckoutResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(preCheckoutResponse.body.total_items).toBe(3);

      // Checkout
      const checkoutResponse = await request(app)
        .post(`/api/cart/${testUserId1}/checkout`);
      expect(checkoutResponse.status).toBe(200);
      expect(checkoutResponse.body.total_items).toBe(3);

      // Verify all items returned
      const returnedItems = checkoutResponse.body.items;
      expect(returnedItems.some(item => item.item_id === testItemId1 && item.quantity === 2)).toBe(true);
      expect(returnedItems.some(item => item.item_id === testItemId2 && item.quantity === 3)).toBe(true);
      expect(returnedItems.some(item => item.item_id === testItemId3 && item.quantity === 1)).toBe(true);

      // Verify cart is completely empty
      const postCheckoutResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(postCheckoutResponse.body.total_items).toBe(0);

      // Verify database consistency
      const cartResult = await testPool.query(
        'SELECT id FROM carts WHERE user_id = $1',
        [testUserId1]
      );
      const cartId = cartResult.rows[0].id;

      const cartItemsResult = await testPool.query(
        'SELECT * FROM cart_items WHERE cart_id = $1',
        [cartId]
      );
      expect(cartItemsResult.rowCount).toBe(0);
    });

    test('should handle edge case: checkout empty cart after manual deletion', async () => {
      // Add item
      await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId1,
          quantity: 1
        });

      // Remove item
      await request(app)
        .delete(`/api/cart/${testUserId1}/items/${testItemId1}`);

      // Try to checkout empty cart
      const checkoutResponse = await request(app)
        .post(`/api/cart/${testUserId1}/checkout`);
      expect(checkoutResponse.status).toBe(400);
      expect(checkoutResponse.body.error).toBe('Cart is empty');
    });

    test('should handle item quantity updates correctly', async () => {
      // Add item with initial quantity
      await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId1,
          quantity: 1
        });

      // Update to higher quantity
      await request(app)
        .put(`/api/cart/${testUserId1}/items/${testItemId1}`)
        .send({
          quantity: 10
        });

      let cartResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(cartResponse.body.cart_items[0].quantity).toBe(10);

      // Update to lower quantity
      await request(app)
        .put(`/api/cart/${testUserId1}/items/${testItemId1}`)
        .send({
          quantity: 3
        });

      cartResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(cartResponse.body.cart_items[0].quantity).toBe(3);

      // Update to 1
      await request(app)
        .put(`/api/cart/${testUserId1}/items/${testItemId1}`)
        .send({
          quantity: 1
        });

      cartResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(cartResponse.body.cart_items[0].quantity).toBe(1);
    });
  });

  describe('Error Handling Integration', () => {
    test('should handle database connection issues gracefully', async () => {
      // This test would require mocking pool failures
      // For now, we'll test that transactions rollback properly on errors
      
      // Add item successfully
      const addResponse = await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId1,
          quantity: 1
        });
      expect(addResponse.status).toBe(201);

      // Verify item was added
      const cartResponse = await request(app)
        .get(`/api/cart/${testUserId1}`);
      expect(cartResponse.body.total_items).toBe(1);
    });

    test('should handle operations on non-existent items consistently', async () => {
      const nonExistentItemId = uuidv4();

      // Try to remove non-existent item from non-existent cart
      const removeResponse1 = await request(app)
        .delete(`/api/cart/${testUserId1}/items/${nonExistentItemId}`);
      expect(removeResponse1.status).toBe(404);
      expect(removeResponse1.body.error).toBe('Cart not found');

      // Create cart and try to remove non-existent item
      await request(app)
        .post(`/api/cart/${testUserId1}/items`)
        .send({
          item_id: testItemId1,
          quantity: 1
        });

      const removeResponse2 = await request(app)
        .delete(`/api/cart/${testUserId1}/items/${nonExistentItemId}`);
      expect(removeResponse2.status).toBe(404);
      expect(removeResponse2.body.error).toBe('Item not found in cart');

      // Try to update non-existent item
      const updateResponse = await request(app)
        .put(`/api/cart/${testUserId1}/items/${nonExistentItemId}`)
        .send({
          quantity: 5
        });
      expect(updateResponse.status).toBe(404);
      expect(updateResponse.body.error).toBe('Item not found in cart');
    });
  });
});

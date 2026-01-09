const request = require('supertest');
const { app, pool } = require('../app');

// static UUIDs for test store and user
describe('Order API', () => {
  let createdOrderId;
  let testItemId;
  const testStoreId = '11111111-1111-1111-1111-111111111111';
  const testUserId = '22222222-2222-2222-2222-222222222222';

  beforeAll(async () => {
    // Insert a test item
    const itemRes = await pool.query(
      `INSERT INTO items (name, quantity, price) VALUES ($1, $2, $3) RETURNING id`,
      ['Test Item', 10, 5.5]
    );
    testItemId = itemRes.rows[0].id;
  });

  afterAll(async () => {
    await pool.query('DELETE FROM order_status');
    await pool.query('DELETE FROM order_items');
    await pool.query('DELETE FROM orders');
    await pool.query('DELETE FROM items');
    await pool.query('DELETE FROM status');
    await pool.end();
  });

  test('should create a new order', async () => {
    const res = await request(app)
      .post('/orders/create')
      .send({
        items: [{ id: testItemId, name: 'Test Item', quantity: 2, price: 5.5 }],
        store_id: testStoreId,
        user_id: testUserId
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.order).toHaveProperty('id');
    createdOrderId = res.body.order.id;
    expect(res.body.order.items.length).toBe(1);
  });

  test('should get order details', async () => {
    const res = await request(app)
      .get(`/orders/${createdOrderId}`);
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveProperty('id');
    expect(res.body).toHaveProperty('items');
  });

  test('should update order status', async () => {
    const res = await request(app)
      .post(`/orders/${createdOrderId}/update`)
      .send({ status: 'processing' });
    expect(res.statusCode).toBe(201);
    expect(res.body.message).toMatch(/Order status updated successfully/);
  });

  test('should return 404 for non-existent order', async () => {
    const res = await request(app)
      .get('/orders/00000000-0000-0000-0000-000000000000');
    expect(res.statusCode).toBe(404);
  });

  test('should not create order with missing fields', async () => {
    const res = await request(app)
      .post('/orders/create')
      .send({ items: [], store_id: '', user_id: '' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/Items array is required/);
  });

  test('should not get order with invalid id', async () => {
    const res = await request(app)
      .get('/orders/invalid-id');
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toMatch(/Valid order ID is required/);
  });

  test('should not update status for missing order', async () => {
    const res = await request(app)
      .post('/orders/00000000-0000-0000-0000-000000000000/update')
      .send({ status: 'processing' });
    expect(res.statusCode).toBe(404);
  });

  test('should not update status with missing status', async () => {
    const res = await request(app)
      .post(`/orders/${createdOrderId}/update`)
      .send({});
    expect(res.statusCode).toBe(400);
  });
});

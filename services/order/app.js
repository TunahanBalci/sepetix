const express = require('express');
const { Pool } = require('pg');
const { v4: uuidv4 } = require('uuid');
const { validate: isUuid } = require('uuid');
const OrderKafkaService = require('./kafka-service');

const app = express();
app.use(express.json());

// DB CONNECTION POOL
const createPool = (config) => {
  return new Pool(config || {
    user: process.env.PG_USER,
    host: process.env.PG_HOST,
    database: process.env.PG_DATABASE,
    password: process.env.PG_PASSWORD,
    port: process.env.PG_PORT,
  });
};

const pool = createPool();

// Helper to get authenticated user id from injected header
const getAuthenticatedUserId = (req) => {
  const raw = req.headers['x-user-uuid'];
  if (!raw) return null;
  return raw;
};

// Initialize Kafka service with database pool
let orderKafkaService;
try {
  orderKafkaService = new OrderKafkaService(pool);
  orderKafkaService.initialize().catch(error => {
    console.error('Failed to initialize Kafka service:', error);
    // Continue without Kafka if it fails
  });
} catch (error) {
  console.error('Failed to create Kafka service:', error);
}

// HEALTH CHECK
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// CREATE ORDER (For admin/manual use, main flow is via Kafka)
app.post('/create', async (req, res) => {
  const { items, store_id, user_id } = req.body;
  
  if (!user_id || !isUuid(user_id) || !store_id || !isUuid(store_id)) {
    return res.status(400).json({ error: 'Valid user_id and store_id are required' });
  }
  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Items array cannot be empty' });
  }
  
  // This endpoint can reuse the same logic as the Kafka consumer for consistency
  try {
    const totalAmount = items.reduce((sum, item) => sum + (item.quantity * item.price), 0);
    const eventData = { user_id, store_id, items, totalAmount };
    
    // Manually trigger the same logic used by the Kafka consumer
    await orderKafkaService.createOrderFromCheckoutEvent(eventData);
    
    res.status(202).json({ message: 'Order creation request accepted and is being processed.' });
  } catch (err) {
    console.error('Error in manual order creation:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET ORDERS BY USER ID
app.get('/user/:userId', async (req, res) => {
  const requestedUserId = req.params.userId;
  const authenticatedUserId = getAuthenticatedUserId(req);

  if (!authenticatedUserId || !isUuid(authenticatedUserId)) {
    return res.status(401).json({ error: 'Unauthorized: Invalid authentication token.' });
  }
  if (authenticatedUserId !== requestedUserId) {
    return res.status(403).json({ error: 'Forbidden: You can only view your own orders.' });
  }
  
  const page = parseInt(req.query.page) || 1;
  const limit = Math.min(parseInt(req.query.limit) || 10, 100);
  const offset = (page - 1) * limit;
  
  try {
    const ordersResult = await pool.query(`
      WITH PagedOrders AS (
        SELECT * FROM orders
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT $2 OFFSET $3
      )
      SELECT
        po.*,
        (SELECT s.name FROM order_status os JOIN status s ON os.status_id = s.id WHERE os.order_id = po.id ORDER BY os.created_at DESC LIMIT 1) as status_name,
        COALESCE(
          json_agg(json_build_object(
            'item_id', i.id,
            'name', i.name,
            'quantity', i.quantity,
            'price', i.price
          )) FILTER (WHERE i.id IS NOT NULL),
          '[]'
        ) as items
      FROM PagedOrders po
      LEFT JOIN order_items oi ON oi.order_id = po.id
      LEFT JOIN items i ON i.id = oi.item_id
      GROUP BY po.id, po.user_id, po.store_id, po.price, po.shipment_code, po.created_at, po.updated_at, po.code
      ORDER BY po.created_at DESC;
    `, [authenticatedUserId, limit, offset]);
    
    const countResult = await pool.query('SELECT COUNT(*) FROM orders WHERE user_id = $1', [authenticatedUserId]);
    const total = parseInt(countResult.rows[0].count);
    
    res.json({
      orders: ordersResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    console.error('Error fetching user orders:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET ORDERS BY STORE ID
app.get('/store/:storeId', async (req, res) => {
  const storeId = req.params.storeId;
  const authenticatedUserId = getAuthenticatedUserId(req);

  if (!authenticatedUserId || !isUuid(authenticatedUserId)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (authenticatedUserId !== storeId) {
    return res.status(403).json({ error: 'Forbidden: You can only view your own store orders.' });
  }
  
  const page = parseInt(req.query.page) || 1;
  const limit = Math.min(parseInt(req.query.limit) || 10, 100);
  const offset = (page - 1) * limit;

  try {
    const ordersResult = await pool.query(`
      WITH PagedOrders AS (
        SELECT * FROM orders
        WHERE store_id = $1
        ORDER BY created_at DESC
        LIMIT $2 OFFSET $3
      )
      SELECT
        po.*,
        (SELECT s.name FROM order_status os JOIN status s ON os.status_id = s.id WHERE os.order_id = po.id ORDER BY os.created_at DESC LIMIT 1) as status_name,
        COALESCE(
          json_agg(json_build_object(
            'item_id', i.id,
            'name', i.name,
            'quantity', i.quantity,
            'price', i.price
          )) FILTER (WHERE i.id IS NOT NULL),
          '[]'
        ) as items
      FROM PagedOrders po
      LEFT JOIN order_items oi ON oi.order_id = po.id
      LEFT JOIN items i ON i.id = oi.item_id
      GROUP BY po.id, po.user_id, po.store_id, po.price, po.shipment_code, po.created_at, po.updated_at, po.code
      ORDER BY po.created_at DESC;
    `, [storeId, limit, offset]);

    const countResult = await pool.query('SELECT COUNT(*) FROM orders WHERE store_id = $1', [storeId]);
    const total = parseInt(countResult.rows[0].count);

    res.json({
      orders: ordersResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    console.error('GET ORDERS BY STORE ERROR:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET SINGLE ORDER DETAILS
app.get('/:id', async (req, res) => {
  const orderId = req.params.id;
  const authenticatedUserId = getAuthenticatedUserId(req);

  if (!authenticatedUserId || !isUuid(authenticatedUserId)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (!orderId || !isUuid(orderId)) {
    return res.status(400).json({ error: 'Valid order ID is required' });
  }

  try {
    const orderResult = await pool.query(
      `SELECT 
        o.*, 
        (
          SELECT s.name FROM order_status os
          JOIN status s ON os.status_id = s.id
          WHERE os.order_id = o.id
          ORDER BY os.created_at DESC LIMIT 1
        ) as status_name,
        COALESCE(
          json_agg(json_build_object(
            'item_id', i.id, 'name', i.name, 'quantity', i.quantity, 'price', i.price
          )) FILTER (WHERE i.id IS NOT NULL),
          '[]'
        ) as items
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       LEFT JOIN items i ON i.id = oi.item_id
       WHERE o.id = $1
       GROUP BY o.id`,
      [orderId]
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    const order = orderResult.rows[0];

    // Security check: user can only access their own orders, unless they are the store owner
    if (order.user_id !== authenticatedUserId && order.store_id !== authenticatedUserId) {
        return res.status(403).json({ error: 'Access denied' });
    }

    res.json({ order });
  } catch (err) {
    console.error('Error fetching order:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// UPDATE ORDER STATUS AND/OR SHIPMENT CODE
app.post('/update/:id', async (req, res) => {
  let { status, shipment_code } = req.body;
  const orderId = req.params.id;
  const userId = getAuthenticatedUserId(req);
  if (!userId || !isUuid(userId)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  
  if (!orderId || !isUuid(orderId)) {
    return res.status(400).json({ error: 'Valid order ID is required' });
  }
  if (!status && !shipment_code) {
    return res.status(400).json({ error: 'Status or shipment_code is required' });
  }
  // Normalize status to seeded values
  const statusMap = new Map([
    ['created', 'Created'],
    ['awaiting shipment', 'Awaiting Shipment'],
    ['awaiting_shipment', 'Awaiting Shipment'],
    ['on the road', 'On the Road'],
    ['on_the_road', 'On the Road'],
    ['completed', 'Completed'],
    ['cancelled', 'Cancelled'],
  ]);
  if (status) {
    const key = String(status).toLowerCase();
    status = statusMap.get(key) || status;
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    
    // Get current order details
    const orderResult = await client.query('SELECT * FROM orders WHERE id = $1', [orderId]);
    if (orderResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Order not found' });
    }
    const order = orderResult.rows[0];

    // Correctly fetch the previous status from the database using the timestamp
    const previousStatusResult = await client.query(`
      SELECT s.name FROM order_status os
      JOIN status s ON os.status_id = s.id
      WHERE os.order_id = $1
      ORDER BY os.created_at DESC LIMIT 1
    `, [orderId]);
    const previousStatus = previousStatusResult.rows.length > 0 ? previousStatusResult.rows[0].name : null;

    // Update shipment code if provided
    if (shipment_code) {
      await client.query('UPDATE orders SET shipment_code = $1, updated_at = NOW() WHERE id = $2', [shipment_code, orderId]);
    }

    // If status provided, append a new status entry
    if (status) {
      let statusResult = await client.query('SELECT id FROM status WHERE name = $1', [status]);
      let statusId;
      if (statusResult.rows.length === 0) {
        // This handles cases where a status might not be in the lookup table yet
        statusResult = await client.query('INSERT INTO status (name) VALUES ($1) RETURNING id', [status]);
      }
      statusId = statusResult.rows[0].id;

      // This will now have the correct timestamp due to the DEFAULT NOW() on the new column
      await client.query(
        'INSERT INTO order_status (order_id, status_id) VALUES ($1, $2)',
        [orderId, statusId]
      );
    }
    
    await client.query('COMMIT');

    // Publish order status change events to Kafka (now with correct previousStatus)
    if (orderKafkaService) {
      // Publish general order update event
      orderKafkaService.publishOrderUpdated(orderId, {
        status: status,
        previousStatus: previousStatus
      }).catch(error => {
        console.error('Failed to publish order updated event:', error);
      });

      // Publish specific status change event
      orderKafkaService.publishOrderStatusChanged(orderId, {
        newStatus: status,
        previousStatus: previousStatus,
        changedBy: 'api',
        reason: 'status_update_request'
      }).catch(error => {
        console.error('Failed to publish order status changed event:', error);
      });

      // Publish specific lifecycle events
      if (status === 'Completed') {
        orderKafkaService.publishOrderCompleted(orderId, {
          finalAmount: order.price,
          completedBy: 'system'
        }).catch(error => {
          console.error('Failed to publish order completed event:', error);
        });
      } else if (status === 'Cancelled') {
        orderKafkaService.publishOrderCancelled(orderId, {
          reason: 'admin_cancelled',
          refundAmount: order.price
        }).catch(error => {
          console.error('Failed to publish order cancelled event:', error);
        });
      }
    }

    res.status(200).json({ orderId, status: status || previousStatus, shipment_code: shipment_code || order.shipment_code });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('Error updating order status:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    if(client) client.release();
  }
});

// Graceful shutdown handling
const gracefulShutdown = async (signal) => {
  console.log(`Received ${signal}, shutting down gracefully...`);
  
  if (orderKafkaService) {
    try {
      await orderKafkaService.disconnect();
      console.log('Kafka service disconnected');
    } catch (error) {
      console.error('Error disconnecting Kafka service:', error);
    }
  }
  
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = { app };

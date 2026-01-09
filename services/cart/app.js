const express = require('express');
const { Pool } = require('pg');
const { validate: isUuid } = require('uuid');
const CartKafkaService = require('./kafka-service');

const app = express();
app.use(express.json());

// Initialize Kafka service
const kafkaService = new CartKafkaService();

// Initialize Kafka service asynchronously
const initializeKafka = async () => {
  try {
    await kafkaService.initialize();
    console.log('Kafka service initialized successfully');
  } catch (error) {
    console.error('Failed to initialize Kafka service:', error);
    // Continue without Kafka - the service should still work for basic operations
  }
};

// Start Kafka initialization (non-blocking)
initializeKafka();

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

let pool = createPool();

const setPool = (newPool) => {
  pool = newPool;
};

// HEALTH CHECK
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// HELPER FUNCTION 
const getOrCreateCart = async (client, userId) => {

  let cartResult = await client.query( // try to find existing
    'SELECT id FROM carts WHERE user_id = $1',
    [userId]
  );

  if (cartResult.rowCount === 0) {
    
    cartResult = await client.query( // create new if doesnt exist
      'INSERT INTO carts (user_id) VALUES ($1) RETURNING id',
      [userId]
    );
  }

  return cartResult.rows[0].id;
};

// ADD ITEM-
app.post('/:userId/items', async (req, res) => {
  const userId = req.params.userId;
  const { item_id, quantity = 1 } = req.body;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (!item_id || !isUuid(item_id)) {
    return res.status(400).json({ error: 'Valid item ID is required' });
  }

  if (!quantity || quantity <= 0 || !Number.isInteger(quantity)) {
    return res.status(400).json({ error: 'Quantity must be a positive integer' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const cartId = await getOrCreateCart(client, userId);

    const existingItem = await client.query(
      'SELECT id, quantity FROM cart_items WHERE cart_id = $1 AND item_id = $2',
      [cartId, item_id]
    );

    if (existingItem.rowCount > 0) {
      const previousQuantity = existingItem.rows[0].quantity;
      const newQuantity = previousQuantity + quantity;
      const result = await client.query(
        'UPDATE cart_items SET quantity = $1 WHERE id = $2 RETURNING id, item_id, quantity',
        [newQuantity, existingItem.rows[0].id]
      );

      await client.query('COMMIT');

      // Publish cart item updated event (quantity increased)
      await kafkaService.publishCartItemUpdated(userId, {
        cartId,
        item_id,
        quantity: newQuantity,
        previousQuantity,
        isUpdate: true
      });

      res.status(200).json({
        message: 'Item quantity updated in cart',
        cart_item: result.rows[0]
      });
    } else {
      const result = await client.query(
        'INSERT INTO cart_items (cart_id, item_id, quantity) VALUES ($1, $2, $3) RETURNING id, item_id, quantity',
        [cartId, item_id, quantity]
      );

      await client.query('COMMIT');

      // Publish cart item added event (new item)
      await kafkaService.publishCartItemAdded(userId, {
        cartId,
        item_id,
        quantity,
        isUpdate: false
      });

      res.status(201).json({
        message: 'Item added to cart',
        cart_item: result.rows[0]
      });
    }
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ADD TO CART ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// REMOVE ITEM 
app.delete('/:userId/items/:itemId', async (req, res) => {
  const userId = req.params.userId;
  const itemId = req.params.itemId;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const cartResult = await client.query(
      'SELECT id FROM carts WHERE user_id = $1',
      [userId]
    );

    if (cartResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Cart not found' });
    }

    const cartId = cartResult.rows[0].id;

    const deleteResult = await client.query(
      'DELETE FROM cart_items WHERE cart_id = $1 AND item_id = $2 RETURNING id',
      [cartId, itemId]
    );

    if (deleteResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item not found in cart' });
    }

    await client.query('COMMIT');

    // Publish cart item removed event
    await kafkaService.publishCartItemRemoved(userId, {
      cartId,
      itemId
    });

    res.status(200).json({ message: 'Item removed from cart' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('REMOVE FROM CART ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// UPDATE ITEM QUANTITY
app.put('/:userId/items/:itemId', async (req, res) => {
  const userId = req.params.userId;
  const itemId = req.params.itemId;
  const { quantity } = req.body;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  if (!quantity || quantity <= 0 || !Number.isInteger(quantity)) {
    return res.status(400).json({ error: 'Quantity must be a positive integer' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const cartResult = await client.query(
      'SELECT id FROM carts WHERE user_id = $1',
      [userId]
    );

    if (cartResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Cart not found' });
    }

    const cartId = cartResult.rows[0].id;

    // Get current quantity before update
    const currentItemResult = await client.query(
      'SELECT quantity FROM cart_items WHERE cart_id = $1 AND item_id = $2',
      [cartId, itemId]
    );

    if (currentItemResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item not found in cart' });
    }

    const previousQuantity = currentItemResult.rows[0].quantity;

    const updateResult = await client.query(
      'UPDATE cart_items SET quantity = $1 WHERE cart_id = $2 AND item_id = $3 RETURNING id, item_id, quantity',
      [quantity, cartId, itemId]
    );

    await client.query('COMMIT');

    // Publish cart item updated event
    await kafkaService.publishCartItemUpdated(userId, {
      cartId,
      item_id: itemId,
      quantity,
      previousQuantity
    });

    res.status(200).json({
      message: 'Item quantity updated',
      cart_item: updateResult.rows[0]
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('UPDATE CART ITEM ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// GET CART ITEMS
app.get('/:userId', async (req, res) => {
  const userId = req.params.userId;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  try {
    const result = await pool.query(
      `SELECT ci.id, ci.item_id, ci.quantity, ci.cart_id
       FROM cart_items ci
       JOIN carts c ON ci.cart_id = c.id
       WHERE c.user_id = $1
       ORDER BY ci.id`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(200).json({
        cart_items: [],
        total_items: 0,
        cartId: null
      });
    }

    // =================================================================
    // PERFORMANCE FIX: Removed the slow, blocking Kafka call.
    // The frontend will now fetch full item details. This makes the API
    // response fast and improves perceived performance.
    // =================================================================
    const cartData = {
        cart_items: result.rows, // Return the raw data
        total_items: result.rows.length,
        cartId: result.rows[0]?.cart_id
    };

    // Publish cart viewed event for analytics (can still do this)
    await kafkaService.publishCartViewed(userId, cartData);

    res.status(200).json(cartData);

  } catch (err) {
    console.error('GET CART ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// CHECKOUT - NEW FLOW: PROCESS FRONTEND DATA & PUBLISH EVENT
app.post('/:userId/checkout', async (req, res) => {
  const userId = req.params.userId;
  const { items: checkoutItems } = req.body; // Expect items from the frontend

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (!checkoutItems || !Array.isArray(checkoutItems) || checkoutItems.length === 0) {
    return res.status(400).json({ error: 'Checkout requires a list of items' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Get user's cart
    const cartResult = await client.query(
      'SELECT id FROM carts WHERE user_id = $1',
      [userId]
    );

    if (cartResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Cart not found' });
    }

    const cartId = cartResult.rows[0].id;

    // Group items by store_id from the frontend payload
    const groups = new Map();
    for (const item of checkoutItems) {
      if (!item.store_id) {
        // Handle potential data issue
        console.warn(`Item ${item.id} is missing a store_id`);
        continue;
      }
      if (!groups.has(item.store_id)) {
        groups.set(item.store_id, []);
      }
      groups.get(item.store_id).push(item);
    }

    if (groups.size === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'No items with valid store information to check out' });
    }

    // Delete all checked-out items from the cart in one query
    const cartItemIdsToDelete = checkoutItems.map(it => it.id);
    await client.query(
      'DELETE FROM cart_items WHERE cart_id = $1 AND id = ANY($2::uuid[])',
      [cartId, cartItemIdsToDelete]
    );

    await client.query('COMMIT');

    // Publish one checkout event per store (asynchronously)
    // This is the core of the new non-blocking flow
    const storeSummaries = [];
    let totalItemsAll = 0;
    let totalAmountAll = 0;
    for (const [storeId, itemsForStore] of groups.entries()) {
      const totalAmount = itemsForStore.reduce((sum, item) => sum + item.price * item.quantity, 0);
      totalItemsAll += itemsForStore.reduce((sum, item) => sum + item.quantity, 0);
      totalAmountAll += totalAmount;
      storeSummaries.push({ store_id: storeId, total_items: itemsForStore.length, total_amount: totalAmount });

      // The order service will listen for this event to create an order
      // The item service will listen to this to decrement stock
      kafkaService.publishCartCheckout(userId, {
        cartId,
        items: itemsForStore.map(({ id, item_id, name, quantity, price, store_id }) => ({ id, item_id, name, quantity, price, store_id })),
        totalItems: itemsForStore.length,
        totalAmount,
        store_id: storeId,
        user_id: userId,
        checkoutAt: new Date().toISOString()
      });
    }

    // Publish a single event for analytics about what was cleared
    kafkaService.publishCartCleared(userId, {
      cartId,
      items: cartItemIdsToDelete.map(itemId => ({ item_id: itemId })),
      totalItems: cartItemIdsToDelete.length,
      reason: 'checkout'
    });

    res.status(200).json({
      message: 'Checkout successful! Your order is being processed.',
      stores: storeSummaries,
      total_checked_out_items: totalItemsAll,
      total_checked_out_amount: totalAmountAll,
    });

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CHECKOUT ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});


// CLEAR CART (administrative endpoint)
app.delete('/:userId/clear', async (req, res) => {
  const userId = req.params.userId;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Get user's cart and items before clearing
    const cartResult = await client.query(
      'SELECT id FROM carts WHERE user_id = $1',
      [userId]
    );

    if (cartResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Cart not found' });
    }

    const cartId = cartResult.rows[0].id;

    // Get all cart items before deletion
    const cartItemsResult = await client.query(
      'SELECT id, item_id, quantity FROM cart_items WHERE cart_id = $1',
      [cartId]
    );

    const cartItems = cartItemsResult.rows;

    // Clear the cart
    await client.query(
      'DELETE FROM cart_items WHERE cart_id = $1',
      [cartId]
    );

    await client.query('COMMIT');

    // Publish cart cleared event
    if (cartItems.length > 0) {
      await kafkaService.publishCartCleared(userId, {
        cartId,
        items: cartItems.map(item => ({
          item_id: item.item_id,
          quantity: item.quantity
        })),
        totalItems: cartItems.length,
        reason: 'manual_clear'
      });
    }

    res.status(200).json({ 
      message: 'Cart cleared successfully',
      cleared_items: cartItems.length
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CLEAR CART ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('Received SIGINT, shutting down gracefully...');
  await kafkaService.disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('Received SIGTERM, shutting down gracefully...');
  await kafkaService.disconnect();
  process.exit(0);
});

module.exports = { app, pool, createPool, setPool, kafkaService };

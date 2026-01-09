const express = require('express');
const { Pool } = require('pg');
const { validate: isUuid } = require('uuid');
const SavedKafkaService = require('./kafka-service');

const app = express();
app.use(express.json());

// Initialize Kafka service
let savedKafkaService;
try {
  savedKafkaService = new SavedKafkaService();
  savedKafkaService.initialize().catch(error => {
    console.error('Failed to initialize Kafka service:', error);
    // Continue without Kafka if it fails
  });
} catch (error) {
  console.error('Failed to create Kafka service:', error);
}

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
const getOrCreateSavedList = async (client, userId) => {
  let result = await client.query(
    'SELECT id FROM saved WHERE user_id = $1',
    [userId]
  );
  
  if (result.rowCount === 0) {
    result = await client.query(
      'INSERT INTO saved (user_id) VALUES ($1) RETURNING id',
      [userId]
    );
  }
  
  return result.rows[0].id;
};

// ADD ITEM
app.post('/add/:userId', async (req, res) => {
  const userId = req.params.userId;
  const { item_id } = req.body;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (!item_id || !isUuid(item_id)) {
    return res.status(400).json({ error: 'Valid item ID is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const savedId = await getOrCreateSavedList(client, userId);

    // Check if this is a new saved list (first item)
    const isNewList = savedId && (await client.query('SELECT COUNT(*) as count FROM saved_items WHERE saved_id = $1', [savedId])).rows[0].count === '0';

    const existingItem = await client.query(
      'SELECT id FROM saved_items WHERE saved_id = $1 AND item_id = $2',
      [savedId, item_id]
    );

    if (existingItem.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Item already saved' });
    }

    const savedItemResult = await client.query(
      'INSERT INTO saved_items (saved_id, item_id) VALUES ($1, $2) RETURNING id',
      [savedId, item_id]
    );

    await client.query('COMMIT');

    const savedItemId = savedItemResult.rows[0].id;

    // Publish Kafka events
    if (savedKafkaService) {
      // If this was a new list, publish list creation event
      if (isNewList) {
        savedKafkaService.publishSavedListCreated(savedId, {
          userId: userId
        }).catch(error => {
          console.error('Failed to publish saved list created event:', error);
        });
      }

      // Publish item saved event
      savedKafkaService.publishItemSaved(savedItemId, {
        userId: userId,
        itemId: item_id,
        source: 'web'
      }).catch(error => {
        console.error('Failed to publish item saved event:', error);
      });

      // Publish behavior analytics
      savedKafkaService.publishSavedBehaviorAnalytics(userId, {
        actionType: 'add',
        itemId: item_id,
        deviceType: 'web',
        timeOfDay: new Date().getHours()
      }).catch(error => {
        console.error('Failed to publish saved behavior analytics:', error);
      });
    }

    res.status(201).json({ 
      message: 'Item added to saved list successfully',
      user_id: userId,
      item_id: item_id
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ADD SAVED ITEM ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// REMOVE ITEM
app.delete('/remove/:userId/:itemId', async (req, res) => {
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

    const savedResult = await client.query(
      'SELECT id FROM saved WHERE user_id = $1',
      [userId]
    );

    if (savedResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'No saved list found for user' });
    }

    const savedId = savedResult.rows[0].id;

    // Get saved item details before deletion
    const savedItemResult = await client.query(
      'SELECT id FROM saved_items WHERE saved_id = $1 AND item_id = $2',
      [savedId, itemId]
    );

    if (savedItemResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item not found in saved list' });
    }

    const savedItemId = savedItemResult.rows[0].id;

    const deleteResult = await client.query(
      'DELETE FROM saved_items WHERE saved_id = $1 AND item_id = $2',
      [savedId, itemId]
    );

    await client.query('COMMIT');

    // Publish Kafka events
    if (savedKafkaService) {
      // Publish item unsaved event
      savedKafkaService.publishItemUnsaved(savedItemId, {
        userId: userId,
        itemId: itemId,
        reason: 'user_removed'
      }).catch(error => {
        console.error('Failed to publish item unsaved event:', error);
      });

      // Publish behavior analytics
      savedKafkaService.publishSavedBehaviorAnalytics(userId, {
        actionType: 'remove',
        itemId: itemId,
        deviceType: 'web',
        timeOfDay: new Date().getHours()
      }).catch(error => {
        console.error('Failed to publish saved behavior analytics:', error);
      });
    }

    res.status(200).json({ 
      message: 'Item removed from saved list successfully',
      user_id: userId,
      item_id: itemId
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('REMOVE SAVED ITEM ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// GET AND REMOVE ITEM FROM SAVED (for adding to cart)
app.post('/checkout/:userId/:itemId', async (req, res) => {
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

    const savedResult = await client.query(
      'SELECT id FROM saved WHERE user_id = $1',
      [userId]
    );

    if (savedResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'No saved list found for user' });
    }

    const savedId = savedResult.rows[0].id;

    const itemResult = await client.query(
      'SELECT id, item_id FROM saved_items WHERE saved_id = $1 AND item_id = $2',
      [savedId, itemId]
    );

    if (itemResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item not found in saved list' });
    }

    const savedItem = itemResult.rows[0];
    // Use current time as conversion time since we don't have created_at in saved_items
    const conversionTime = 0; // Default to 0 or remove this tracking

    await client.query(
      'DELETE FROM saved_items WHERE saved_id = $1 AND item_id = $2',
      [savedId, itemId]
    );

    await client.query('COMMIT');

    // Publish Kafka events
    if (savedKafkaService) {
      // Publish item moved to cart event (conversion tracking)
      savedKafkaService.publishItemMovedToCart(savedItem.id, {
        userId: userId,
        itemId: itemId,
        conversionTime: conversionTime
      }).catch(error => {
        console.error('Failed to publish item moved to cart event:', error);
      });

      // Publish behavior analytics
      savedKafkaService.publishSavedBehaviorAnalytics(userId, {
        actionType: 'checkout',
        itemId: itemId,
        sessionDuration: conversionTime,
        deviceType: 'web',
        timeOfDay: new Date().getHours()
      }).catch(error => {
        console.error('Failed to publish saved behavior analytics:', error);
      });
    }

    res.status(200).json({ 
      message: 'Item retrieved and removed from saved list successfully',
      user_id: userId,
      item_id: itemId
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('GET AND REMOVE SAVED ITEM ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// GET ALL SAVED ITEMS
app.get('/:userId', async (req, res) => {
  const userId = req.params.userId;
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const offset = (page - 1) * limit;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (limit > 100) {
    return res.status(400).json({ error: 'Limit cannot exceed 100 items' });
  }

  try {
    const result = await pool.query(
      `SELECT si.item_id, si.id as saved_item_id
       FROM saved s 
       INNER JOIN saved_items si ON s.id = si.saved_id 
       WHERE s.user_id = $1 
       ORDER BY si.id DESC 
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );

    const countResult = await pool.query(
      `SELECT COUNT(si.id) as total
       FROM saved s 
       INNER JOIN saved_items si ON s.id = si.saved_id 
       WHERE s.user_id = $1`,
      [userId]
    );

    const totalItems = parseInt(countResult.rows[0]?.total || 0, 10);
    const totalPages = Math.ceil(totalItems / limit);

    // =================================================================
    // PERFORMANCE FIX: Removed the slow, blocking Kafka call.
    // The frontend will now fetch full item details. This makes the API
    // response fast and improves perceived performance.
    // =================================================================
    const savedItems = result.rows; 

    res.status(200).json({
      saved_items: savedItems,
      pagination: {
        currentPage: page,
        totalPages,
        totalItems,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1
      }
    });
    
  } catch (err) {
    console.error('GET SAVED ITEMS ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// CHECK IF ITEM IS SAVED
app.get('/check/:userId/:itemId', async (req, res) => {
  const userId = req.params.userId;
  const itemId = req.params.itemId;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  try {
    const result = await pool.query(
      `SELECT 1 
       FROM saved s 
       INNER JOIN saved_items si ON s.id = si.saved_id 
       WHERE s.user_id = $1 AND si.item_id = $2`,
      [userId, itemId]
    );

    res.status(200).json({
      is_saved: result.rowCount > 0,
      user_id: userId,
      item_id: itemId
    });
  } catch (err) {
    console.error('CHECK SAVED ITEM ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// Graceful shutdown handling
const gracefulShutdown = async (signal) => {
  console.log(`Received ${signal}, shutting down gracefully...`);
  
  if (savedKafkaService) {
    try {
      await savedKafkaService.disconnect();
      console.log('Kafka service disconnected');
    } catch (error) {
      console.error('Error disconnecting Kafka service:', error);
    }
  }
  
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = { app, pool, createPool, setPool };
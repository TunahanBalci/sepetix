const express = require('express');
const { Pool } = require('pg');
const { validate: isUuid } = require('uuid');
const StoreKafkaService = require('./kafka-service');

const app = express();
app.use(express.json());

// Initialize Kafka service
let storeKafkaService;
try {
  storeKafkaService = new StoreKafkaService();
  storeKafkaService.initialize().catch(error => {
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

const pool = createPool();

// Allow pool override for testing
const getPool = () => app.locals.pool || pool;

// HEALTH CHECK
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// GET ALL STORES WITH PAGINATION
app.get('', async (req, res) => {
  const page = parseInt(req.query.page, 10);
  const limit = parseInt(req.query.limit, 10);

  // Validate page and limit: must be positive integers
  if ((req.query.page && (!Number.isInteger(page) || page < 1)) ||
      (req.query.limit && (!Number.isInteger(limit) || limit < 1))) {
    return res.status(400).json({ error: 'Page and limit must be positive integers' });
  }

  const safePage = page || 1;
  const safeLimit = Math.min(limit || 10, 100);
  const offset = (safePage - 1) * safeLimit;

  try {
    const countResult = await getPool().query('SELECT COUNT(*) as total FROM stores');
    const totalStores = parseInt(countResult.rows[0].total);
    const totalPages = Math.ceil(totalStores / safeLimit);

    const result = await getPool().query(
      'SELECT id, name, image_url, created_at, updated_at FROM stores ORDER BY created_at DESC LIMIT $1 OFFSET $2',
      [safeLimit, offset]
    );

    // Publish store listing analytics
    if (storeKafkaService && result.rows.length > 0) {
      storeKafkaService.publishStoreAnalytics('store.listing.viewed', {
        totalStores: totalStores,
        requestedPage: safePage,
        requestedLimit: safeLimit,
        returnedCount: result.rows.length,
        viewedAt: new Date().toISOString()
      }).catch(error => {
        console.error('Failed to publish store listing analytics:', error);
      });
    }

    res.json({
      stores: result.rows,
      pagination: {
        currentPage: safePage,
        totalPages: totalPages,
        totalStores: totalStores,
        limit: safeLimit,
        hasNextPage: safePage < totalPages,
        hasPreviousPage: safePage > 1
      }
    });
  } catch (err) {
    console.error('GET STORES ERROR:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// STORE DETAILS
app.get('/:id', async (req, res) => {
  const storeId = req.params.id;
  
  if (!storeId || !isUuid(storeId)) {
    return res.status(400).json({ error: 'Valid store ID is required' });
  }

  try {
    const result = await getPool().query(
      'SELECT id, name, image_url, phone, created_at, updated_at FROM stores WHERE id = $1',
      [storeId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }

    const store = result.rows[0];

    // Publish store view analytics
    if (storeKafkaService && typeof storeKafkaService.publishStoreAnalytics === 'function') {
      storeKafkaService.publishStoreAnalytics('store.details.viewed', {
        storeId: store.id,
        storeName: store.name,
        viewedAt: new Date().toISOString()
      }).catch(error => {
        console.error('Failed to publish store view analytics:', error);
      });
    }

    res.json(store);
  } catch (err) {
    console.error('GET STORE ERROR:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
 
// CREATE STORE
app.post('/', async (req, res) => {
  const { id, name, image_url } = req.body;
  
  if (!id || !isUuid(id)) {
    return res.status(400).json({ error: 'Valid store ID is required' });
  }
  
  if (!name || name.trim().length === 0) {
    return res.status(400).json({ error: 'Name is required and cannot be empty' });
  }
  
  const imageUrl = image_url || '/nfs/images/stores/default.png';
  
  try {
    // Check if store with this ID already exists
    const existingStore = await getPool().query('SELECT id FROM stores WHERE id = $1', [id]);
    if (existingStore.rows.length > 0) {
      return res.status(409).json({ error: 'Store with this ID already exists' });
    }
    
    const result = await getPool().query(
      'INSERT INTO stores (id, name, image_url) VALUES ($1, $2, $3) RETURNING id, name, image_url, created_at, updated_at',
      [id, name.trim(), imageUrl]
    );
    
    const createdStore = result.rows[0];

    // Publish store created event to Kafka
    if (storeKafkaService) {
      storeKafkaService.publishStoreCreated(createdStore.id, {
        name: createdStore.name,
        image_url: createdStore.image_url,
        created_at: createdStore.created_at
      }).catch(error => {
        console.error('Failed to publish store created event:', error);
      });
    }
    
    res.status(201).json({ 
      message: 'Store created successfully',
      store: createdStore
    });
  } catch (err) {
    console.error('CREATE STORE ERROR:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE STORE
app.delete('/:id', async (req, res) => {
  const storeId = req.params.id;
  
  if (!storeId || !isUuid(storeId)) {
    return res.status(400).json({ error: 'Valid store ID is required' });
  }

  try {
    const result = await getPool().query(
      'DELETE FROM stores WHERE id = $1 RETURNING id, name, image_url',
      [storeId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }

    const deletedStore = result.rows[0];

    // Publish store deleted event to Kafka
    if (storeKafkaService) {
      storeKafkaService.publishStoreDeleted(deletedStore.id, {
        name: deletedStore.name,
        image_url: deletedStore.image_url
      }).catch(error => {
        console.error('Failed to publish store deleted event:', error);
      });
    }

    res.json({ 
      message: 'Store deleted successfully',
      deletedStore: deletedStore
    });
  } catch (err) {
    console.error('DELETE STORE ERROR:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// UPDATE STORE
app.put('/:id', async (req, res) => {
  const storeId = req.params.id;
  const { name, image_url, phone } = req.body;
  
  if (!storeId || !isUuid(storeId)) {
    return res.status(400).json({ error: 'Valid store ID is required' });
  }

  if (!name && !image_url && !phone) {
    return res.status(400).json({ error: 'At least one field (name, image_url, or phone) must be provided' });
  }

  try {
    // Get existing store data for comparison
    const existingStoreResult = await getPool().query(
      'SELECT id, name, image_url, phone FROM stores WHERE id = $1', 
      [storeId]
    );
    
    if (existingStoreResult.rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }

    const existingStore = existingStoreResult.rows[0];
    
    const updateFields = [];
    const updateValues = [];
    let paramIndex = 1;
    const updatedFields = [];

    if (name && name.trim().length > 0) {
      updateFields.push(`name = $${paramIndex++}`);
      updateValues.push(name.trim());
      updatedFields.push('name');
    }
    
    if (image_url) {
      updateFields.push(`image_url = $${paramIndex++}`);
      updateValues.push(image_url);
      updatedFields.push('image_url');
    }

    if (phone) {
      updateFields.push(`phone = $${paramIndex++}`);
      updateValues.push(phone);
      updatedFields.push('phone');
    }

    updateFields.push(`updated_at = NOW()`);
    updateValues.push(storeId);

    const query = `UPDATE stores SET ${updateFields.join(', ')} WHERE id = $${paramIndex} RETURNING id, name, image_url, phone, created_at, updated_at`;
    
    const result = await getPool().query(query, updateValues);
    const updatedStore = result.rows[0];

    // Publish store updated event to Kafka
    if (storeKafkaService) {
      storeKafkaService.publishStoreUpdated(updatedStore.id, {
        updatedFields: updatedFields,
        previousData: {
          name: existingStore.name,
          image_url: existingStore.image_url,
          phone: existingStore.phone
        },
        newData: {
          name: updatedStore.name,
          image_url: updatedStore.image_url,
          phone: updatedStore.phone
        },
        updated_at: updatedStore.updated_at
      }).catch(error => {
        console.error('Failed to publish store updated event:', error);
      });
    }
    
    res.json({ 
      message: 'Store updated successfully',
      store: updatedStore
    });
  } catch (err) {
    console.error('UPDATE STORE ERROR:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Graceful shutdown handling
const gracefulShutdown = async (signal) => {
  console.log(`Received ${signal}, shutting down gracefully...`);
  
  if (storeKafkaService) {
    try {
      await storeKafkaService.disconnect();
      console.log('Kafka service disconnected');
    } catch (error) {
      console.error('Error disconnecting Kafka service:', error);
    }
  }
  
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = { app, pool, createPool, getPool };

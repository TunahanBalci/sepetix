const express = require('express');
const { Pool } = require('pg');
const { validate: isUuid } = require('uuid');
const UserKafkaService = require('./kafka-service');

const app = express();

// DB CONNECTION POOL (moved up to be available for Kafka initialization)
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

// Initialize Kafka service with database pool
let userKafkaService = null;
const initializeKafka = async () => {
  try {
    userKafkaService = new UserKafkaService(pool);
    await userKafkaService.initialize();
    console.log('User Kafka service initialized successfully');
  } catch (error) {
    console.error('Failed to initialize User Kafka service:', error);
    // Continue without Kafka if it fails - don't break the service
    userKafkaService = null;
  }
};

// Initialize Kafka on startup
initializeKafka();

// Enable CORS for frontend development
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', 'http://localhost:3000');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  
  if (req.method === 'OPTIONS') {
    res.sendStatus(200);
  } else {
    next();
  }
});

app.use(express.json());

// HEALTH CHECK
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// CREATE USER
app.post('/', async (req, res) => {
  const { id, name, surname, email, phone } = req.body;
  
  if (!id) return res.status(400).json({ error: 'ID is required' });
  if (!name) return res.status(400).json({ error: 'Name is required' });
  if (!surname) return res.status(400).json({ error: 'Surname is required' });
  if (!email) return res.status(400).json({ error: 'Email is required' });
  if (!phone) return res.status(400).json({ error: 'Phone is required' });

  // VALIDATE ID FORMAT
  if (!isUuid(id)) {
    return res.status(400).json({ error: 'Invalid ID format' });
  }

  // VALIDATE EMAIL
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Check if user with this ID already exists
    const idCheck = await client.query('SELECT 1 FROM users WHERE id = $1', [id]);
    if (idCheck.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'User with this ID already exists' });
    }
    
    const emailCheck = await client.query('SELECT 1 FROM users WHERE email = $1', [email]);
    if (emailCheck.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Email already exists' });
    }
    
    const result = await client.query(
      'INSERT INTO users (id, name, surname, email, phone) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, surname, email, phone, created_at', 
      [id, name, surname, email, phone]
    );
    
    await client.query('COMMIT');
    
    // Publish user created event to Kafka
    if (userKafkaService) {
      await userKafkaService.publishUserCreated(result.rows[0]);
    }
    
    res.status(201).json({ 
      message: 'User created successfully', 
      user: result.rows[0] 
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CREATE USER ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// GET USER BY ID
app.get('/id/', async (req, res) => {
  const { userId } = req.query;

  if (!userId) {
    return res.status(400).json({ error: 'User ID is required' });
  }

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  try {
    const result = await pool.query(
      'SELECT id, name, surname, email, phone, created_at, updated_at FROM users WHERE id = $1', 
      [userId]
    );
    
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    // Publish user profile viewed event to Kafka
    if (userKafkaService) {
      await userKafkaService.publishUserViewed(userId, result.rows[0]);
    }
    
    res.status(200).json({ user: result.rows[0] });
  } catch (err) {
    console.error('GET USER ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// GET USER BY EMAIL
app.get('/email/', async (req, res) => {
  const { email } = req.query;

  // VALIDATE EMAIL
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  try {
    const result = await pool.query(
      'SELECT id, name, surname, email, phone, created_at, updated_at FROM users WHERE email = $1', 
      [email]
    );
    
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    // Publish user profile viewed event to Kafka
    if (userKafkaService) {
      await userKafkaService.publishUserViewed(result.rows[0].id, result.rows[0]);
    }
    
    res.status(200).json({ user: result.rows[0] });
  } catch (err) {
    console.error('GET USER BY EMAIL ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// GET USER ADDRESSES
app.get('/address/', async (req, res) => {
  const { userId } = req.query;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  try {
    // First check if user exists
    const userCheck = await pool.query('SELECT 1 FROM users WHERE id = $1', [userId]);
    if (userCheck.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const result = await pool.query(
      'SELECT id, address FROM addresses WHERE user_id = $1 ORDER BY id DESC', 
      [userId]
    );
    
    // Publish addresses viewed event to Kafka
    if (userKafkaService) {
      await userKafkaService.publishAddressesViewed(userId, result.rows);
    }
    
    res.status(200).json({ addresses: result.rows });
  } catch (err) {
    console.error('GET USER ADDRESSES ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// UPDATE USER
app.post('/update/', async (req, res) => {
  const { name, surname, email, phone, userId } = req.body;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (!name && !surname && !email && !phone) {
    return res.status(400).json({ error: 'At least one field (name, surname, email, phone) must be provided' });
  }

  // Email validation if provided
  if (email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const userCheck = await client.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (userCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }
    
    const previousUserData = userCheck.rows[0];

    if (email) {
      const emailCheck = await client.query('SELECT 1 FROM users WHERE email = $1 AND id != $2', [email, userId]);
      if (emailCheck.rowCount > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Email already exists' });
      }
    }

    const updates = [];
    const values = [];
    let paramIndex = 1;

    if (name !== undefined) {
      updates.push(`name = $${paramIndex}`);
      values.push(name);
      paramIndex++;
    }
    if (surname !== undefined) {
      updates.push(`surname = $${paramIndex}`);
      values.push(surname);
      paramIndex++;
    }
    if (email !== undefined) {
      updates.push(`email = $${paramIndex}`);
      values.push(email);
      paramIndex++;
    }
    if (phone !== undefined) {
      updates.push(`phone = $${paramIndex}`);
      values.push(phone);
      paramIndex++;
    }
    
    updates.push(`updated_at = NOW()`);
    values.push(userId);

    const query = `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING id, name, surname, email, phone, updated_at`;
    const result = await client.query(query, values);
    
    await client.query('COMMIT');
    
    // Publish user updated event to Kafka
    if (userKafkaService) {
      const updatedFields = [];
      if (name !== undefined) updatedFields.push('name');
      if (surname !== undefined) updatedFields.push('surname');
      if (email !== undefined) updatedFields.push('email');
      if (phone !== undefined) updatedFields.push('phone');
      
      await userKafkaService.publishUserUpdated(userId, previousUserData, result.rows[0], updatedFields);
    }
    
    res.status(200).json({ 
      message: 'User updated successfully', 
      user: result.rows[0] 
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('UPDATE USER ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// DELETE USER
app.delete('/delete/', async (req, res) => {
  const { userId } = req.query;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const userCheck = await client.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (userCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }
    
    const userData = userCheck.rows[0];
    await client.query('DELETE FROM users WHERE id = $1', [userId]);
    
    await client.query('COMMIT');
    
    // Publish user deleted event to Kafka
    if (userKafkaService) {
      await userKafkaService.publishUserDeleted(userId, userData);
    }
    
    res.status(200).json({ message: 'User deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('DELETE USER ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// ADD NEW USER ADDRESS
app.post('/address/create', async (req, res) => {
  const { userId, address } = req.body;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }
  
  if (!address) return res.status(400).json({ error: 'Address is required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Check if user exists
    const userCheck = await client.query('SELECT 1 FROM users WHERE id = $1', [userId]);
    if (userCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }
    
    const countResult = await client.query(
      'SELECT COUNT(*) FROM addresses WHERE user_id = $1',
      [userId]
    );
    const addressCount = parseInt(countResult.rows[0].count, 10);
    if (addressCount >= 5) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'User cannot have more than 5 addresses' });
    }
    
    const addressResult = await client.query(
      'INSERT INTO addresses (user_id, address) VALUES ($1, $2) RETURNING id, address',
      [userId, address]
    );
    
    await client.query('COMMIT');
    
    // Publish address created event to Kafka
    if (userKafkaService) {
      await userKafkaService.publishAddressCreated(userId, addressResult.rows[0]);
    }
    
    res.status(201).json({ 
      message: 'Address added successfully', 
      address: addressResult.rows[0] 
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CREATE ADDRESS ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// UPDATE USER ADDRESS
app.post('/address/update', async (req, res) => {
  const { userId, addressId, address } = req.body;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }
  
  if (!addressId) return res.status(400).json({ error: 'Address ID is required' });
  if (!address) return res.status(400).json({ error: 'Address is required' });

  if (!isUuid(addressId)) {
    return res.status(400).json({ error: 'Invalid address ID format' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const check = await client.query(
      'SELECT address FROM addresses WHERE user_id = $1 AND id = $2',
      [userId, addressId]
    );
    if (check.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Address not found for this user' });
    }
    
    const previousAddress = check.rows[0].address;
    
    const result = await client.query(
      'UPDATE addresses SET address = $1 WHERE id = $2 RETURNING id, address',
      [address, addressId]
    );
    
    await client.query('COMMIT');
    
    // Publish address updated event to Kafka
    if (userKafkaService) {
      await userKafkaService.publishAddressUpdated(userId, addressId, previousAddress, address);
    }
    
    res.status(200).json({ 
      message: 'Address updated successfully', 
      address: result.rows[0] 
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('UPDATE ADDRESS ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// DELETE USER ADDRESS
app.post('/address/delete', async (req, res) => {
  const { userId, addressId } = req.body;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }
  
  if (!addressId) return res.status(400).json({ error: 'Address ID is required' });

  if (!isUuid(addressId)) {
    return res.status(400).json({ error: 'Invalid address ID format' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const check = await client.query(
      'SELECT address FROM addresses WHERE user_id = $1 AND id = $2',
      [userId, addressId]
    );
    if (check.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Address not found for this user' });
    }
    
    const addressData = check.rows[0];
    
    await client.query(
      'DELETE FROM addresses WHERE user_id = $1 AND id = $2',
      [userId, addressId]
    );
    
    await client.query('COMMIT');
    
    // Publish address deleted event to Kafka
    if (userKafkaService) {
      await userKafkaService.publishAddressDeleted(userId, addressId, addressData);
    }
    
    res.status(200).json({ message: 'Address deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('DELETE ADDRESS ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// CONVERT USER TO STORE
app.post('/convert-to-store', async (req, res) => {
  // Get user ID from JWT token (injected by API gateway as X-User-UUID header) 
  // or from request body as fallback
  let userId = req.headers['x-user-uuid'] || req.headers['X-User-UUID'];
  
  // If JWT header extraction failed, try to get from request body
  if (!userId || userId === '{{.jwt_sub}}') {
    userId = req.body.userId;
  }
  
  console.log('Convert to store request - Headers:', req.headers);
  console.log('Convert to store request - Body:', req.body);
  console.log('User ID extracted:', userId);
  
  if (!userId) {
    return res.status(401).json({ error: 'User authentication required' });
  }

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  const client = await pool.connect();
  try {
    // Check if user exists
    const userCheck = await client.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (userCheck.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const userData = userCheck.rows[0];
    
    // Prepare store data for Kafka event (prefer provided store_name from request)
    const incomingStoreName = req.body.store_name;
    const resolvedStoreName = (typeof incomingStoreName === 'string' && incomingStoreName.trim())
      ? incomingStoreName.trim()
      : (`${userData.name || ''} ${userData.surname || ''}`.trim() || userData.email.split('@')[0]);

    const storeData = {
      id: userId, // Use same ID for store as user
      name: resolvedStoreName,
      email: userData.email,
      surname: userData.surname,
      phone: userData.phone
    };

    // Publish user converted to store event to Kafka - let store service handle creation
    if (userKafkaService) {
      await userKafkaService.publishUserConvertedToStore(userId, storeData);
      
      res.status(200).json({ 
        message: 'User conversion to store initiated. Store will be created shortly.',
        storeId: userId
      });
    } else {
      res.status(500).json({ error: 'Kafka service not available' });
    }
    
  } catch (err) {
    console.error('CONVERT TO STORE ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// Graceful shutdown handling
const gracefulShutdown = async (signal) => {
  console.log(`Received ${signal}, shutting down gracefully...`);
  
  try {
    if (userKafkaService) {
      await userKafkaService.disconnect();
      console.log('User Kafka service disconnected');
    }
    
    if (pool) {
      await pool.end();
      console.log('Database pool closed');
    }
    
    console.log('Graceful shutdown completed');
    process.exit(0);
  } catch (error) {
    console.error('Error during graceful shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = { app, pool, createPool, setPool, userKafkaService };

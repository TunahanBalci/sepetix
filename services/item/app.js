const express = require('express');
const { Pool } = require('pg');
const { validate: isUuid } = require('uuid');
const ItemKafkaService = require('./kafka-service');
const requestLogger = require('./middleware/request-logger');

const app = express();
// Increase JSON body size limit to handle base64-encoded images (frontend enforces ~4MB logical cap)
app.use(express.json({ limit: '10mb' }));

// Add detailed request logging for debugging
app.use(requestLogger);

// Initialize Kafka service
const kafkaService = new ItemKafkaService();

// Initialize Kafka service asynchronously
const initializeKafka = async () => {
  try {
    await kafkaService.initialize();
    console.log('Kafka service initialized successfully');
  } catch (error) {
    console.error('Failed to initialize Kafka service:', error);
    process.exit(1);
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

// Helper function to build image data from item ID and image UUID  
const buildImageData = (itemId, imageUuid) => {
  return {
    item_id: itemId,
    image_uuid: imageUuid
  };
};

// Helper function to get main image data for an item
const getMainImageData = async (itemId, mainImageId) => {
  if (!mainImageId) return null;
  
  try {
    const result = await pool.query(
      'SELECT image_uuid FROM item_images WHERE id = $1',
      [mainImageId]
    );
    
    if (result.rows.length === 0) return null;
    
    return buildImageData(itemId, result.rows[0].image_uuid);
  } catch (error) {
    console.error('Error getting main image data:', error);
    return null;
  }
};

// HEALTH CHECK
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// GET ALL CATEGORIES
app.get('/categories', async (req, res) => {
  try {
    const result = await pool.query('SELECT id, name FROM categories ORDER BY name');
    res.status(200).json(result.rows);
  } catch (err) {
    console.error('GET CATEGORIES ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// NEW: GET ALL BRANDS
app.get('/brands', async (req, res) => {
    try {
        const result = await pool.query('SELECT DISTINCT brand FROM items WHERE brand IS NOT NULL ORDER BY brand');
        // Return an array of strings
        res.status(200).json(result.rows.map(row => row.brand));
    } catch (err) {
        console.error('GET BRANDS ERROR:', err);
        res.status(500).json({ error: 'An internal server error occurred' });
    }
});


// GET ITEMS BY CATEGORY
app.get('/categories/:id/items', async (req, res) => {
  const categoryId = req.params.id;
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const offset = (page - 1) * limit;

  if (limit > 100) {
    return res.status(400).json({ error: 'Limit cannot exceed 100 items' });
  }

  try {
    const result = await pool.query(
      `SELECT i.id, i.store_id, i.title, i.description, i.price, i.discount_percentage, i.shipping_price,
              i.stock, i.created_at, i.updated_at, i.brand,
              main_img.image_uuid as main_image_uuid
       FROM items i 
       LEFT JOIN item_images main_img ON i.main_image_id = main_img.id 
       WHERE i.category_id = $1 
       ORDER BY i.created_at DESC 
       LIMIT $2 OFFSET $3`,
      [categoryId, limit, offset]
    );

    // Build image data for each item
    const itemsWithImages = result.rows.map(item => ({
      ...item,
      main_image_data: item.main_image_uuid ? buildImageData(item.id, item.main_image_uuid) : null,
      main_image_uuid: undefined // Remove UUID from response for security
    }));

    const countResult = await pool.query(
      'SELECT COUNT(*) FROM items WHERE category_id = $1',
      [categoryId]
    );
    const totalItems = parseInt(countResult.rows[0].count, 10);
    const totalPages = Math.ceil(totalItems / limit);

    res.status(200).json({
      items: itemsWithImages,
      pagination: {
        currentPage: page,
        totalPages,
        totalItems,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1
      }
    });
  } catch (err) {
    console.error('GET ITEMS BY CATEGORY ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// GET ITEMS FOR STORE OWNER (authenticated by JWT store ID)
app.get('/items', async (req, res) => {
  // Get store ID from JWT token (injected by API gateway as X-Store-ID header)
  let storeId = req.headers['x-store-id'] || req.headers['X-Store-ID'] || req.headers['x-user-uuid'] || req.headers['X-User-UUID'];
  
  if (!storeId || storeId === '{{.jwt_sub}}') {
    // Fallback to query parameter if JWT processing failed
    storeId = req.query.store_id;
  }
  
  console.log('Get store items request - Headers:', req.headers);
  console.log('Store ID extracted:', storeId);
  
  if (!storeId) {
    return res.status(401).json({ error: 'Store authentication required' });
  }

  if (!isUuid(storeId)) {
    return res.status(400).json({ error: 'Invalid store ID format' });
  }

  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const offset = (page - 1) * limit;

  if (limit > 100) {
    return res.status(400).json({ error: 'Limit cannot exceed 100 items' });
  }

  try {
    const result = await pool.query(
      `SELECT i.id, i.store_id, i.title, i.description, i.stock, i.created_at, i.updated_at,
              i.main_image_id, main_img.image_uuid as main_image_uuid, i.brand,
              i.price, i.discount_percentage, i.shipping_price
       FROM items i 
       LEFT JOIN item_images main_img ON i.main_image_id = main_img.id 
       WHERE i.store_id = $1 
       ORDER BY i.created_at DESC 
       LIMIT $2 OFFSET $3`,
      [storeId, limit, offset]
    );

    // Return items with image UUIDs for frontend to construct paths
    const itemsWithImageData = result.rows.map(item => ({
      ...item,
      main_image_data: item.main_image_uuid ? buildImageData(item.id, item.main_image_uuid) : null,
      main_image_uuid: undefined // Remove UUID from response for security
    }));

    const countResult = await pool.query(
      'SELECT COUNT(*) FROM items WHERE store_id = $1',
      [storeId]
    );
    const totalItems = parseInt(countResult.rows[0].count, 10);
    const totalPages = Math.ceil(totalItems / limit);

    res.status(200).json({
      items: itemsWithImageData,
      pagination: {
        currentPage: page,
        totalPages,
        totalItems,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1
      }
    });
  } catch (err)
  {
    console.error('GET STORE OWNER ITEMS ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// GET ITEMS BY STORE ID - More specific route should come first
app.get('/store/:storeId/items', async (req, res) => {
  const storeId = req.params.storeId;
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const offset = (page - 1) * limit;

  if (!isUuid(storeId)) {
    return res.status(400).json({ error: 'Invalid store ID format' });
  }

  if (limit > 100) {
    return res.status(400).json({ error: 'Limit cannot exceed 100 items' });
  }

  try {
    const result = await pool.query(
      `SELECT i.id, i.store_id, i.title, i.description, i.price, i.discount_percentage, i.shipping_price,
              i.stock, i.created_at, i.updated_at, i.brand,
              main_img.image_uuid as main_image_uuid
       FROM items i 
       LEFT JOIN item_images main_img ON i.main_image_id = main_img.id 
       WHERE i.store_id = $1 
       ORDER BY i.created_at DESC 
       LIMIT $2 OFFSET $3`,
      [storeId, limit, offset]
    );

    // Build image data for each item
    const itemsWithImages = result.rows.map(item => ({
      ...item,
      main_image_data: item.main_image_uuid ? buildImageData(item.id, item.main_image_uuid) : null,
      main_image_uuid: undefined // Remove UUID from response for security
    }));

    const countResult = await pool.query(
      'SELECT COUNT(*) FROM items WHERE store_id = $1',
      [storeId]
    );
    const totalItems = parseInt(countResult.rows[0].count, 10);
    const totalPages = Math.ceil(totalItems / limit);

    res.status(200).json({
      items: itemsWithImages,
      pagination: {
        currentPage: page,
        totalPages,
        totalItems,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1
      }
    });
  } catch (err) {
    console.error('GET STORE ITEMS ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// REVISED AND ENHANCED: LIST ITEMS + FILTERING
app.get('/', async (req, res) => {
  const { 
    sort = 'newest', 
    search, // If 'search' is present, other filters are ignored
    page = 1, 
    limit = 20,
    store_id,
    category_id,
    brands, // Expects a comma-separated string
    price_min,
    price_max,
    discount_min,
    low_stock // Expects 'true'
  } = req.query;

  const pageNum = parseInt(page);
  const limitNum = parseInt(limit);
  const offset = (pageNum - 1) * limitNum;

  if (limitNum > 100) {
    return res.status(400).json({ error: 'Limit cannot exceed 100 items' });
  }

  try {
    let query = `
      SELECT i.id, i.store_id, i.title, i.description, i.price, i.discount_percentage, i.shipping_price,
             i.stock, i.created_at, i.updated_at, i.brand,
             main_img.image_uuid as main_image_uuid
      FROM items i 
      LEFT JOIN item_images main_img ON i.main_image_id = main_img.id
    `;
    let countQuery = `SELECT COUNT(i.id) FROM items i`;
    let params = [];
    let whereConditions = [];

    // IMPORTANT: If a search term is provided, it OVERRIDES all other filters as requested.
    if (search) {
      whereConditions.push(`i.title ILIKE $${params.length + 1}`);
      params.push(`%${search}%`);
    } else {
      // Apply all other filters only if there is no search term
      if (store_id && isUuid(store_id)) {
        whereConditions.push(`i.store_id = $${params.length + 1}`);
        params.push(store_id);
      }
      if (category_id && isUuid(category_id)) {
          whereConditions.push(`i.category_id = $${params.length + 1}`);
          params.push(category_id);
      }
      if (brands) {
          const brandList = brands.split(',');
          // Use ANY for array matching in PostgreSQL
          whereConditions.push(`i.brand = ANY($${params.length + 1}::text[])`);
          params.push(brandList);
      }
      if (price_min) {
          whereConditions.push(`i.price >= $${params.length + 1}`);
          params.push(parseFloat(price_min));
      }
      if (price_max) {
          whereConditions.push(`i.price <= $${params.length + 1}`);
          params.push(parseFloat(price_max));
      }
      if (discount_min) {
          whereConditions.push(`i.discount_percentage >= $${params.length + 1}`);
          params.push(parseInt(discount_min, 10));
      }
      if (low_stock === 'true') {
          // Low stock is less than 10, but not zero (still in stock)
          whereConditions.push(`i.stock > 0 AND i.stock < 10`);
      }
    }

    if (whereConditions.length > 0) {
      const whereClause = ` WHERE ${whereConditions.join(' AND ')}`;
      query += whereClause;
      countQuery += whereClause;
    }
    
    let orderBy = '';
    switch (sort) {
      case 'price_asc':
        orderBy = ' ORDER BY i.price ASC';
        break;
      case 'price_desc':
        orderBy = ' ORDER BY i.price DESC';
        break;
      case 'newest':
      default:
        orderBy = ' ORDER BY i.created_at DESC';
        break;
    }

    query += orderBy;
    query += ` LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limitNum, offset);

    // Execute both queries
    const result = await pool.query(query, params);
    // For the count query, we need to use the same params *except* for limit and offset
    const countParams = params.slice(0, -2);
    const countResult = await pool.query(countQuery, countParams);
    
    const totalItems = parseInt(countResult.rows[0].count, 10);
    const totalPages = Math.ceil(totalItems / limitNum);

    // Return items with image data for frontend to construct paths
    const itemsWithImageData = result.rows.map(item => ({
      ...item,
      main_image_data: item.main_image_uuid ? buildImageData(item.id, item.main_image_uuid) : null,
      main_image_uuid: undefined // Remove UUID from response for security
    }));

    res.status(200).json({
      items: itemsWithImageData,
      pagination: {
        currentPage: pageNum,
        totalPages,
        totalItems,
        limit: limitNum,
        hasNextPage: pageNum < totalPages,
        hasPrevPage: pageNum > 1
      }
    });
  } catch (err) {
    console.error('LIST ITEMS ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// DETAILS - INDIVIDUAL
app.get('/:id', async (req, res) => {
  const itemId = req.params.id;

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  try {
    // ✅ FIXED: Joined with 'categories' table to fetch category name
    const itemResult = await pool.query(
      `SELECT i.id, i.store_id, i.title, i.description, i.main_image_id, i.stock,
              i.created_at, i.updated_at, i.price, i.discount_percentage, i.shipping_price,
              i.category_id, c.name as category_name, i.brand,
              main_img.image_uuid as main_image_uuid
       FROM items i
       LEFT JOIN item_images main_img ON i.main_image_id = main_img.id
       LEFT JOIN categories c ON i.category_id = c.id
       WHERE i.id = $1`,
      [itemId]
    );

    if (itemResult.rowCount === 0) {
      return res.status(404).json({ error: 'Item not found' });
    }

    const imagesResult = await pool.query(
      'SELECT id, image_uuid, image_index FROM item_images WHERE item_id = $1 ORDER BY image_index',
      [itemId]
    );

    const propertiesResult = await pool.query(
      'SELECT property_name, property_value FROM item_properties WHERE item_id = $1 ORDER BY property_name',
      [itemId]
    );

    const item = itemResult.rows[0];

    // ✅ FIXED: Create the nested category object the frontend expects
    item.category = {
        id: item.category_id,
        name: item.category_name
    };
    delete item.category_name; // Clean up the flat property

    // Return main image data instead of URL
    item.main_image_data = item.main_image_uuid ? buildImageData(itemId, item.main_image_uuid) : null;
    delete item.main_image_uuid; // Remove UUID from response for security

    // Return image data for all images
    item.images = imagesResult.rows.map(img => ({
      id: img.id,
      image_data: buildImageData(itemId, img.image_uuid),
      image_index: img.image_index
    }));

    // Add additional_images field for frontend compatibility
    item.additional_images = item.images.filter(img => img.image_index !== 'main');

    // Add properties to the item
    item.properties = propertiesResult.rows;

    // Publish item viewed event for analytics (fire and forget - no coupling)
    kafkaService.publishItemViewed(itemId, {
      storeId: item.store_id,
      title: item.title,
      viewedAt: new Date().toISOString()
    }).catch(error => {
      console.warn('Failed to publish item viewed event:', error.message);
    });

    // Publish store info request for event-driven store data (no coupling)
    if (item.store_id) {
      kafkaService.publishStoreInfoRequest(itemId, item.store_id).catch(error => {
        console.warn('Failed to publish store info request:', error.message);
      });
    }

    res.status(200).json({ item });
  } catch (err) {
    console.error('GET ITEM ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// CREATE NEW ITEM
app.post('/create', async (req, res) => {
  // Get store ID from JWT token (injected by API gateway as X-Store-ID header)
  let storeId = req.headers['x-store-id'] || req.headers['X-Store-ID'] || req.headers['x-user-uuid'] || req.headers['X-User-UUID'];
  
  // If JWT header extraction failed, try to get from request body
  if (!storeId || storeId === '{{.jwt_sub}}') {
    storeId = req.body.store_id;
  }
  
  console.log('Create item request - Headers:', req.headers);
  console.log('Create item request - Body:', req.body);
  console.log('Store ID extracted:', storeId);
  
  const { title, description, price = 0, images = [], stock = 0, category_id, brand, properties = [],
          discount_percentage = 0, shipping_price = 0 } = req.body;

  if (!storeId) {
    return res.status(401).json({ error: 'Store authentication required' });
  }
  
  if (!title) return res.status(400).json({ error: 'Title is required' });
  if (!description) return res.status(400).json({ error: 'Description is required' });
  if (!price || price < 0) return res.status(400).json({ error: 'Valid price is required' });
  if (images.length === 0) return res.status(400).json({ error: 'At least one image is required' });
  if (!category_id) return res.status(400).json({ error: 'Category is required' });
  if (!brand) return res.status(400).json({ error: 'Brand is required' });

  if (!isUuid(storeId)) {
    return res.status(400).json({ error: 'Invalid store ID format' });
  }

  // Validate images (max 4 images)
  if (images.length > 4) {
    return res.status(400).json({ error: 'Maximum 4 images allowed' });
  }

  // Validate properties (max 10 properties)
  if (properties.length > 10) {
    return res.status(400).json({ error: 'Maximum 10 properties allowed' });
  }

  // Validate property format
  for (let i = 0; i < properties.length; i++) {
    const prop = properties[i];
    if (!prop.property_name || !prop.property_value) {
      return res.status(400).json({ error: `Property ${i + 1}: Both name and value are required` });
    }
    if (prop.property_name.length > 50) {
      return res.status(400).json({ error: `Property ${i + 1}: Name must be 50 characters or less` });
    }
    if (prop.property_value.length > 50) {
      return res.status(400).json({ error: `Property ${i + 1}: Value must be 50 characters or less` });
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Create item WITHOUT images first (will be updated later via Kafka)
    const itemResult = await client.query(
      `INSERT INTO items (store_id, title, description, price, discount_percentage, shipping_price, main_image_id, stock, category_id, brand) 
       VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8, $9) 
       RETURNING id, store_id, title, description, price, discount_percentage, shipping_price, main_image_id, stock, category_id, brand, created_at, updated_at`,
      [storeId, title, description, price, discount_percentage, shipping_price, stock, category_id, brand]
    );

    const itemId = itemResult.rows[0].id;
    
    // Insert properties if any
    if (properties.length > 0) {
      const propertyInserts = properties.map((prop, index) => 
        client.query(
          'INSERT INTO item_properties (item_id, property_name, property_value) VALUES ($1, $2, $3)',
          [itemId, prop.property_name.trim(), prop.property_value.trim()]
        )
      );
      await Promise.all(propertyInserts);
    }
    
    await client.query('COMMIT');

    // Publish item created event
    const createdItem = itemResult.rows[0];
    await kafkaService.publishItemCreated(itemId, createdItem);

    // Publish image upload request event to upload service
    await kafkaService.publishImageUploadRequest(itemId, {
      itemId,
      storeId,
      images: images.map((img, index) => ({
        data: img.data, // base64 data
        name: img.name,
        type: img.type,
        index: index === 0 ? 'main' : (index + 1).toString()
      }))
    });

    res.status(201).json({
      message: 'Item created successfully. Images are being processed.',
      item: {
        ...itemResult.rows[0],
        images_processing: true
      }
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CREATE ITEM ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// UPDATE ITEM
app.post('/:id/update', async (req, res) => {
  const itemId = req.params.id;
  
  // Get store ID from JWT token (injected by API gateway as X-Store-ID header)
  let storeId = req.headers['x-store-id'] || req.headers['X-Store-ID'] || req.headers['x-user-uuid'] || req.headers['X-User-UUID'];
  
  // If JWT header extraction failed, try to get from request body  
  if (!storeId || storeId === '{{.jwt_sub}}') {
    storeId = req.body.store_id;
  }
  
  console.log('Update item request - Headers:', req.headers);
  console.log('Update item request - Body:', req.body);
  console.log('Store ID extracted:', storeId);
  
  const { title, description, stock, properties, price, discount_percentage, shipping_price, category_id, brand } = req.body;

  if (!storeId) {
    return res.status(401).json({ error: 'Store authentication required' });
  }

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  if (!isUuid(storeId)) {
    return res.status(400).json({ error: 'Invalid store ID format' });
  }

  if (!title && !description && stock === undefined && !properties && !category_id && !brand) {
    return res.status(400).json({ error: 'At least one field must be provided for update' });
  }

  // Validate properties if provided
  if (properties) {
    if (properties.length > 10) {
      return res.status(400).json({ error: 'Maximum 10 properties allowed' });
    }

    for (let i = 0; i < properties.length; i++) {
      const prop = properties[i];
      if (!prop.property_name || !prop.property_value) {
        return res.status(400).json({ error: `Property ${i + 1}: Both name and value are required` });
      }
      if (prop.property_name.length > 50) {
        return res.status(400).json({ error: `Property ${i + 1}: Name must be 50 characters or less` });
      }
      if (prop.property_value.length > 50) {
        return res.status(400).json({ error: `Property ${i + 1}: Value must be 50 characters or less` });
      }
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check if item exists and belongs to the store
    const itemCheck = await client.query(
      'SELECT store_id FROM items WHERE id = $1', 
      [itemId]
    );
    if (itemCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item not found' });
    }

    // Verify store ownership
    if (itemCheck.rows[0].store_id !== storeId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'You can only update your own items' });
    }

    const updates = [];
    const values = [];
    let paramIndex = 1;

    if (title !== undefined) {
      updates.push(`title = $${paramIndex}`);
      values.push(title);
      paramIndex++;
    }
    if (description !== undefined) {
      updates.push(`description = $${paramIndex}`);
      values.push(description);
      paramIndex++;
    }
    if (stock !== undefined) {
      updates.push(`stock = $${paramIndex}`);
      values.push(stock);
      paramIndex++;
    }
    if (price !== undefined) {
      updates.push(`price = $${paramIndex}`);
      values.push(price);
      paramIndex++;
    }
    if (discount_percentage !== undefined) {
      updates.push(`discount_percentage = $${paramIndex}`);
      values.push(discount_percentage);
      paramIndex++;
    }
    if (shipping_price !== undefined) {
      updates.push(`shipping_price = $${paramIndex}`);
      values.push(shipping_price);
      paramIndex++;
    }
    if (category_id !== undefined) {
      // ✅ FIXED: Added missing '$' for the parameterized query
      updates.push(`category_id = $${paramIndex}`);
      values.push(category_id);
      paramIndex++;
    }
    if (brand !== undefined) {
      updates.push(`brand = $${paramIndex}`);
      values.push(brand);
      paramIndex++;
    }

    updates.push(`updated_at = NOW()`);
    values.push(itemId);

    const query = `UPDATE items SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING id, store_id, title, description, main_image_id, stock, updated_at, category_id, brand`;
    const result = await client.query(query, values);

    // Update properties if provided
    if (properties !== undefined) {
      // Delete existing properties
      await client.query('DELETE FROM item_properties WHERE item_id = $1', [itemId]);
      
      // Insert new properties
      if (properties.length > 0) {
        const propertyInserts = properties.map((prop) => 
          client.query(
            'INSERT INTO item_properties (item_id, property_name, property_value) VALUES ($1, $2, $3)',
            [itemId, prop.property_name.trim(), prop.property_value.trim()]
          )
        );
        await Promise.all(propertyInserts);
      }
    }

    await client.query('COMMIT');

    // Publish item updated event
    const updatedItem = result.rows[0];
    await kafkaService.publishItemUpdated(itemId, {
      ...updatedItem,
      updatedFields: { title, description, stock }
    });

    res.status(200).json({
      message: 'Item updated successfully',
      item: result.rows[0]
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('UPDATE ITEM ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// DELETE ITEM
app.post('/:id/delete', async (req, res) => {
  const itemId = req.params.id;
  
  // Get store ID from JWT token (injected by API gateway as X-Store-ID header)
  let storeId = req.headers['x-store-id'] || req.headers['X-Store-ID'] || req.headers['x-user-uuid'] || req.headers['X-User-UUID'];
  
  // If JWT header extraction failed, try to get from request body  
  if (!storeId || storeId === '{{.jwt_sub}}') {
    storeId = req.body.store_id;
  }
  
  console.log('Delete item request - Headers:', req.headers);
  console.log('Delete item request - Body:', req.body);
  console.log('Store ID extracted:', storeId);

  if (!storeId) {
    return res.status(401).json({ error: 'Store authentication required' });
  }

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  if (!isUuid(storeId)) {
    return res.status(400).json({ error: 'Invalid store ID format' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Get item data before deletion for the event and verify ownership
    const itemData = await client.query(
      'SELECT id, store_id, title, description, stock FROM items WHERE id = $1',
      [itemId]
    );
    
    if (itemData.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item not found' });
    }

    const deletedItem = itemData.rows[0];

    // Verify store ownership
    if (deletedItem.store_id !== storeId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'You can only delete your own items' });
    }

    await client.query('DELETE FROM items WHERE id = $1', [itemId]);

    await client.query('COMMIT');

    // Publish item deleted event
    await kafkaService.publishItemDeleted(itemId, {
      ...deletedItem,
      deletedAt: new Date().toISOString()
    });

    res.status(200).json({ message: 'Item deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('DELETE ITEM ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// GET ITEM IMAGES - Returns all images for an item with URLs
app.get('/:id/images', async (req, res) => {
  const itemId = req.params.id;

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  try {
    // Get item to verify it exists
    const itemResult = await pool.query(
      'SELECT id, main_image_id FROM items WHERE id = $1',
      [itemId]
    );

    if (itemResult.rowCount === 0) {
      return res.status(404).json({ error: 'Item not found' });
    }

    // Get all images for the item
    const imagesResult = await pool.query(
      'SELECT id, image_uuid, image_index FROM item_images WHERE item_id = $1 ORDER BY image_index',
      [itemId]
    );

    const images = imagesResult.rows.map(img => ({
      id: img.id,
      image_data: buildImageData(itemId, img.image_uuid),
      image_index: img.image_index,
      is_main: img.id === itemResult.rows[0].main_image_id
    }));

    res.status(200).json({
      item_id: itemId,
      images: images,
      main_image_id: itemResult.rows[0].main_image_id
    });
  } catch (err) {
    console.error('GET ITEM IMAGES ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// REDUCE STOCK (for purchases)
app.post('/:id/reduce-stock', async (req, res) => {
  const itemId = req.params.id;
  const { amount } = req.body;

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  if (!amount || amount <= 0) {
    return res.status(400).json({ error: 'Amount must be a positive number' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const stockCheck = await client.query('SELECT stock FROM items WHERE id = $1', [itemId]);
    if (stockCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item not found' });
    }

    const currentStock = stockCheck.rows[0].stock;
    if (currentStock < amount) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Insufficient stock' });
    }

    const result = await client.query(
      'UPDATE items SET stock = stock - $1 WHERE id = $2 RETURNING id, stock, store_id, title',
      [amount, itemId]
    );

    const updatedItem = result.rows[0];
    const newStock = updatedItem.stock;

    await client.query('COMMIT');

    // Publish stock updated event
    await kafkaService.publishStockUpdated(itemId, {
      itemId,
      storeId: updatedItem.store_id,
      title: updatedItem.title,
      previousStock: currentStock,
      currentStock: newStock,
      amountReduced: amount,
      reason: 'purchase'
    });

    // Check and publish stock alerts if needed
    await kafkaService.checkAndPublishStockAlerts(itemId, newStock, currentStock);

    res.status(200).json({
      message: 'Stock reduced successfully',
      item: {
        id: result.rows[0].id,
        new_stock: result.rows[0].stock,
        reduced_amount: amount
      }
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('REDUCE STOCK ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// UPDATE STOCK (for inventory management)
app.post('/:id/update-stock', async (req, res) => {
  const itemId = req.params.id;
  const { stock, reason = 'manual_update' } = req.body;

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  if (stock === undefined || stock < 0) {
    return res.status(400).json({ error: 'Stock must be a non-negative number' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const stockCheck = await client.query(
      'SELECT stock, store_id, title FROM items WHERE id = $1', 
      [itemId]
    );
    
    if (stockCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item not found' });
    }

    const previousStock = stockCheck.rows[0].stock;
    const itemData = stockCheck.rows[0];

    const result = await client.query(
      'UPDATE items SET stock = $1, updated_at = NOW() WHERE id = $2 RETURNING id, stock',
      [stock, itemId]
    );

    await client.query('COMMIT');

    // Publish stock updated event
    await kafkaService.publishStockUpdated(itemId, {
      itemId,
      storeId: itemData.store_id,
      title: itemData.title,
      previousStock,
      currentStock: stock,
      stockChange: stock - previousStock,
      reason
    });

    // Check and publish stock alerts if needed
    await kafkaService.checkAndPublishStockAlerts(itemId, stock, previousStock);

    res.status(200).json({
      message: 'Stock updated successfully',
      item: {
        id: result.rows[0].id,
        new_stock: result.rows[0].stock,
        previous_stock: previousStock,
        stock_change: stock - previousStock
      }
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('UPDATE STOCK ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// Helper function to get item details by ID (used by Kafka service)
const getItemDetails = async (itemId) => {
  try {
    const itemResult = await pool.query(
      `SELECT i.id, i.store_id, i.title, i.description, i.main_image_id, i.stock, 
              i.created_at, i.updated_at, i.price,
              main_img.image_uuid as main_image_uuid
       FROM items i 
       LEFT JOIN item_images main_img ON i.main_image_id = main_img.id 
       WHERE i.id = $1`,
      [itemId]
    );

    if (itemResult.rowCount === 0) {
      return null;
    }

    const imagesResult = await pool.query(
      'SELECT id, image_uuid, image_index FROM item_images WHERE item_id = $1 ORDER BY image_index',
      [itemId]
    );

    const propertiesResult = await pool.query(
      'SELECT property_name, property_value FROM item_properties WHERE item_id = $1 ORDER BY property_name',
      [itemId]
    );

    const item = itemResult.rows[0];
    
    // Return main image data
    item.main_image_data = item.main_image_uuid ? buildImageData(itemId, item.main_image_uuid) : null;
    delete item.main_image_uuid;
    
    // Return image data for all images
    item.images = imagesResult.rows.map(img => ({
      id: img.id,
      image_data: buildImageData(itemId, img.image_uuid),
      image_index: img.image_index
    }));

    // Add properties
    item.properties = propertiesResult.rows;

    return item;
  } catch (error) {
    console.error('Error getting item details:', error);
    return null;
  }
};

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

module.exports = { app, pool, createPool, setPool, kafkaService, getItemDetails };

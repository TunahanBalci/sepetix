const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs').promises;
const { v4: uuidv4, validate: isUuid } = require('uuid');
const { Kafka } = require('kafkajs');

const app = express();

// Note: Don't use express.json() or express.urlencoded() with file uploads
// Multer will handle the form data parsing including both files and fields

// NFS mount path - inside Docker container, NFS is mounted at /app/nfs
const NFS_MOUNT_PATH = '/app/nfs';

// Initialize Kafka
const kafka = new Kafka({
  clientId: process.env.KAFKA_CLIENT_ID || 'upload-service',
  brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
});

const producer = kafka.producer();

// Initialize Kafka producer
const initializeKafka = async () => {
  try {
    // --- FIX START: Add Admin Client to create topics ---
    const admin = kafka.admin();
    await admin.connect();
    console.log('Kafka Admin client connected');

    const topicsToCreate = [
      { topic: 'sepetix.item.events', numPartitions: 1, replicationFactor: 1 },
      { topic: 'sepetix.store.events', numPartitions: 1, replicationFactor: 1 }
    ];

    const existingTopics = await admin.listTopics();
    const topicsToActuallyCreate = topicsToCreate.filter(
      t => !existingTopics.includes(t.topic)
    );

    if (topicsToActuallyCreate.length > 0) {
      console.log('Creating topics:', topicsToActuallyCreate.map(t => t.topic));
      await admin.createTopics({
        validateOnly: false,
        waitForLeaders: true,
        topics: topicsToActuallyCreate,
      });
      console.log('Topics created successfully');
    } else {
      console.log('All required topics for upload-service already exist.');
    }
    
    await admin.disconnect();
    console.log('Kafka Admin client disconnected');
    // --- FIX END ---

    await producer.connect();
    
    // Create consumer to listen for image upload requests
    const consumer = kafka.consumer({ groupId: 'upload-service-group' });
    await consumer.connect();
    await consumer.subscribe({ topic: 'sepetix.item.events', fromBeginning: false });
    await consumer.subscribe({ topic: 'sepetix.store.events', fromBeginning: false });
    
    await consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        try {
          const event = JSON.parse(message.value.toString());
          await handleEvent(event);
        } catch (error) {
          console.error('Error processing Kafka message:', error);
        }
      },
    });
    
    console.log('Upload service connected to Kafka');
  } catch (error) {
    console.error('Failed to connect to Kafka:', error);
    process.exit(1);
  }
};

const EventTypes = {
    ITEM_IMAGES_UPLOAD_REQUESTED: 'item.images.upload.requested',
    STORE_IMAGE_UPLOAD_REQUESTED: 'store.image.upload.requested'
}

// Handle incoming Kafka events
const handleEvent = async (event) => {
  try {
    console.log(`Upload service received event: ${event.eventType}`);
    
    switch (event.eventType) {
      case EventTypes.ITEM_IMAGES_UPLOAD_REQUESTED:
        await handleImageUploadRequest(event.data);
        break;
      case EventTypes.STORE_IMAGE_UPLOAD_REQUESTED:
        await handleStoreImageUploadRequest(event.data);
        break;
      default:
        console.log(`Unhandled event type: ${event.eventType}`);
    }
  } catch (error) {
    console.error('Error handling event:', error);
  }
};

// Handle image upload requests from item service
const handleImageUploadRequest = async (data) => {
  try {
    console.log(`Processing image upload request for item: ${data.itemId}`);
    
    const uploadedImages = [];
    
    // Create directory structure for the item
    const itemDir = path.join(NFS_MOUNT_PATH, 'images/items', data.itemId);
    await fs.mkdir(itemDir, { recursive: true });
    
    // Process each image
    for (const image of data.images) {
      try {
        // Convert base64 to buffer if needed
        let imageBuffer;
        if (image.data.startsWith('data:')) {
          // Handle base64 data URL
          const base64Data = image.data.split(',')[1];
          imageBuffer = Buffer.from(base64Data, 'base64');
        } else {
          // Handle direct base64
          imageBuffer = Buffer.from(image.data, 'base64');
        }
        
        // Generate unique UUID for each image
        const imageUuid = uuidv4();
        const filename = `${imageUuid}.png`;
        const filePath = path.join(itemDir, filename);
        
        // Write file to NFS
        await fs.writeFile(filePath, imageBuffer);
        
        // Generate URL for frontend to access directly from NFS mount
        const imageUrl = `/nfs/images/items/${data.itemId}/${filename}`;
        
        uploadedImages.push({
          index: image.index,
          imageId: imageUuid,
          url: imageUrl,
          filename,
          originalName: image.name
        });
        
        console.log(`Uploaded image: ${filename} for item: ${data.itemId}`);
      } catch (imageError) {
        console.error(`Failed to upload image ${image.index} for item ${data.itemId}:`, imageError);
      }
    }
    
    // Publish images uploaded event
    await publishEvent('item.images.uploaded', data.itemId, {
      itemId: data.itemId,
      storeId: data.storeId,
      images: uploadedImages,
      uploadedAt: new Date().toISOString()
    });
    
    console.log(`Completed image upload for item: ${data.itemId}, uploaded ${uploadedImages.length} images`);
    
  } catch (error) {
    console.error('Failed to handle image upload request:', error);
    
    // Publish failure event
    await publishEvent('item.images.upload.failed', data.itemId, {
      itemId: data.itemId,
      error: error.message,
      failedAt: new Date().toISOString()
    });
  }
};

// Handle store image upload requests from store service
const handleStoreImageUploadRequest = async (data) => {
  try {
    console.log(`Processing store image upload request for store: ${data.storeId}`);
    
    // Create directory structure for the store
    const storeDir = path.join(NFS_MOUNT_PATH, 'images/stores', data.storeId);
    await fs.mkdir(storeDir, { recursive: true });
    
    try {
      // Convert base64 to buffer if needed
      let imageBuffer;
      if (data.image.data.startsWith('data:')) {
        // Handle base64 data URL
        const base64Data = data.image.data.split(',')[1];
        imageBuffer = Buffer.from(base64Data, 'base64');
      } else {
        // Handle direct base64
        imageBuffer = Buffer.from(data.image.data, 'base64');
      }
      
      // Generate unique UUID for the image
      const imageUuid = uuidv4();
      const filename = `${imageUuid}.png`;
      const filePath = path.join(storeDir, filename);
      
      // Write file to NFS
      await fs.writeFile(filePath, imageBuffer);
      
      // Generate URL for frontend to access directly from NFS mount
      const imageUrl = `/nfs/images/stores/${data.storeId}/${filename}`;
      
      console.log(`Uploaded store image: ${filename} for store: ${data.storeId}`);
      
      // Publish store image uploaded event
      await publishStoreEvent('store.image.uploaded', data.storeId, {
        storeId: data.storeId,
        imageId: imageUuid,
        url: imageUrl,
        filename,
        originalName: data.image.name,
        uploadedAt: new Date().toISOString()
      });
      
    } catch (imageError) {
      console.error(`Failed to upload store image for store ${data.storeId}:`, imageError);
      throw imageError;
    }
    
    console.log(`Completed store image upload for store: ${data.storeId}`);
    
  } catch (error) {
    console.error('Failed to handle store image upload request:', error);
    
    // Publish failure event
    await publishStoreEvent('store.image.upload.failed', data.storeId, {
      storeId: data.storeId,
      error: error.message,
      failedAt: new Date().toISOString()
    });
  }
};

// Initialize Kafka on startup (after NFS_MOUNT_PATH is defined)
initializeKafka();

// Helper function to publish events to Kafka
const publishEvent = async (eventType, itemId, data) => {
  try {
    const event = {
      eventType,
      aggregateId: itemId,
      data: {
        ...data,
        timestamp: new Date().toISOString()
      },
      version: '1.0.0'
    };

    await producer.send({
      topic: 'sepetix.item.events',
      messages: [{
        key: itemId,
        value: JSON.stringify(event)
      }]
    });

    console.log(`Published event: ${eventType} for item: ${itemId}`);
  } catch (error) {
    console.error('Failed to publish Kafka event:', error);
    // Don't throw error - image upload should succeed even if event publishing fails
  }
};

// Helper function to publish store events to Kafka
const publishStoreEvent = async (eventType, storeId, data) => {
  try {
    const event = {
      eventType,
      aggregateId: storeId,
      data: {
        ...data,
        timestamp: new Date().toISOString()
      },
      version: '1.0.0'
    };

    await producer.send({
      topic: 'sepetix.store.events',
      messages: [{
        key: storeId,
        value: JSON.stringify(event)
      }]
    });

    console.log(`Published store event: ${eventType} for store: ${storeId}`);
  } catch (error) {
    console.error('Failed to publish store Kafka event:', error);
    // Don't throw error - image upload should succeed even if event publishing fails
  }
};

// Configure multer for handling file uploads
const storage = multer.memoryStorage(); // Store files in memory temporarily
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 1024 * 1024, // 1MB limit per file
    files: 1 // Only one file per request
  },
  fileFilter: (req, file, cb) => {
    console.log('Multer fileFilter called with file:', file);
    // Check if file is an image
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      console.log('File rejected - not an image:', file.mimetype);
      cb(new Error('Only image files are allowed'), false);
    }
  }
});

// Middleware to verify JWT token (extract from API gateway headers)
const verifyAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  
  // In a real implementation, you would verify the JWT token here
  // For now, we'll assume the API gateway has already verified it
  next();
};

// Helper function to verify store ownership
const verifyStoreOwnership = async (userId, storeId) => {
  // In this system, store ID is the same as user ID (owner)
  // So if the user ID matches the store ID, the user owns the store
  if (userId === storeId) {
    return true;
  }
  
  console.log(`Store ownership verification failed: User ${userId} is not owner of store ${storeId}`);
  return false;
};

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Debug endpoint to test form data parsing
app.post('/debug-upload', (req, res, next) => {
  console.log('=== DEBUG UPLOAD START ===');
  console.log('Headers:', req.headers);
  console.log('Content-Type:', req.headers['content-type']);
  next();
}, upload.single('image'), (req, res) => {
  console.log('=== AFTER MULTER ===');
  console.log('Body:', req.body);
  console.log('File:', req.file);
  console.log('=== DEBUG UPLOAD END ===');
  
  res.json({
    hasFile: !!req.file,
    body: req.body,
    file: req.file ? {
      fieldname: req.file.fieldname,
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size
    } : null
  });
});

// Upload item image endpoint
app.post('/item-image', verifyAuth, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const { itemId, imageIndex } = req.body;
    
    // Get store ID from JWT token (injected by API gateway as X-Store-ID header)
    const storeId = req.headers['x-store-id'] || req.headers['X-Store-ID'];
    
    if (!itemId) {
      return res.status(400).json({ error: 'Item ID is required' });
    }

    if (!storeId) {
      return res.status(400).json({ error: 'Store ID is required from authentication' });
    }

    if (!imageIndex) {
      return res.status(400).json({ error: 'Image index is required' });
    }

    // Validate image index
    const validIndexes = ['main', '2', '3', '4'];
    if (!validIndexes.includes(imageIndex)) {
      return res.status(400).json({ error: 'Invalid image index' });
    }

    // Create directory structure: /nfs/images/items/{store_uuid}/
    const storeItemsDir = path.join(NFS_MOUNT_PATH, 'images/items', storeId);
    
    try {
      await fs.mkdir(storeItemsDir, { recursive: true });
    } catch (error) {
      console.error('Failed to create directory:', error);
      return res.status(500).json({ error: 'Failed to create image directory' });
    }

    // Use item ID as filename: /nfs/images/items/{store_uuid}/{item_uuid}.png
    const filename = `${itemId}.png`;
    const filePath = path.join(storeItemsDir, filename);

    // Write the file to NFS
    try {
      await fs.writeFile(filePath, req.file.buffer);
    } catch (error) {
      console.error('Failed to write file:', error);
      return res.status(500).json({ error: 'Failed to save image file' });
    }

    // Return the image URL for frontend to access directly from NFS mount
    const imageUrl = `/nfs/images/items/${storeId}/${itemId}.png`;
    
    // Publish Kafka event for image upload
    await publishEvent('item.image.uploaded', itemId, {
      imageIndex,
      storeId,
      imageUrl,
      filename,
      fileSize: req.file.size,
      mimeType: req.file.mimetype
    });
    
    res.json({
      message: 'Image uploaded successfully',
      imageUrl: imageUrl,
      itemId: itemId,
      storeId: storeId,
      imageIndex: imageIndex
    });

  } catch (error) {
    console.error('Upload error:', error);
    
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'File size too large. Maximum 1MB allowed.' });
      }
      return res.status(400).json({ error: 'File upload error: ' + error.message });
    }
    
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Upload store image endpoint
app.post('/store-image', (req, res, next) => {
  console.log('=== STORE IMAGE UPLOAD START ===');
  console.log('Headers:', req.headers);
  console.log('Content-Type:', req.headers['content-type']);
  next();
}, verifyAuth, upload.single('image'), async (req, res) => {
  try {
    console.log('=== AFTER MULTER PROCESSING ===');
    console.log('Request body:', req.body);
    console.log('Request file:', req.file ? 'Present' : 'Missing');
    console.log('All headers:', JSON.stringify(req.headers, null, 2));
    
    if (!req.file) {
      console.log('ERROR: No file in request - multer did not process file');
      return res.status(400).json({ error: 'No image file provided' });
    }

    // Get user ID from JWT token (injected by API gateway as X-User-UUID header)
    // Try both case variations since headers might be normalized differently
    let userId = req.headers['x-user-uuid'] || req.headers['X-User-UUID'] || req.headers['X-USER-UUID'];
    
    // If API Gateway header injection isn't working, extract from JWT token directly
    if (!userId || userId === '{{.jwt_sub}}') {
      console.log('API Gateway header injection not working, extracting from JWT token...');
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          const token = authHeader.substring(7); // Remove 'Bearer ' prefix
          const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
          userId = payload.sub;
          console.log('Extracted userId from JWT:', userId);
        } catch (error) {
          console.error('Failed to extract userId from JWT token:', error);
        }
      }
    }
    
    // Get store ID from request body
    const { storeId } = req.body;
    
    console.log('Final extracted userId:', userId);
    console.log('Extracted storeId:', storeId);
    console.log('UserId type:', typeof userId);
    console.log('UserId length:', userId ? userId.length : 'undefined');
    
    if (!userId) {
      return res.status(401).json({ error: 'User authentication required' });
    }
    
    if (!storeId) {
      return res.status(400).json({ error: 'Store ID is required' });
    }

    // Validate that both IDs are valid UUIDs
    console.log('Validating userId UUID:', userId);
    if (!isUuid(userId)) {
      console.log('UUID validation failed for userId:', userId);
      return res.status(400).json({ error: 'Invalid user ID format' });
    }
    
    if (!isUuid(storeId)) {
      return res.status(400).json({ error: 'Invalid store ID format' });
    }

    // Verify that the authenticated user owns the store
    const isOwner = await verifyStoreOwnership(userId, storeId);
    if (!isOwner) {
      return res.status(403).json({ error: 'Access denied: You are not authorized to upload images for this store' });
    }

    // Create directory for stores 
    const storesDir = path.join(NFS_MOUNT_PATH, 'images/stores');
    
    try {
      await fs.mkdir(storesDir, { recursive: true });
    } catch (error) {
      console.error('Failed to create directory:', error);
      return res.status(500).json({ error: 'Failed to create image directory' });
    }

    // Use store ID as filename: /nfs/images/stores/{store_uuid}.png
    const filename = `${storeId}.png`;
    const filePath = path.join(storesDir, filename);

    // Write the file to NFS
    try {
      await fs.writeFile(filePath, req.file.buffer);
    } catch (error) {
      console.error('Failed to write file:', error);
      return res.status(500).json({ error: 'Failed to save image file' });
    }

    // Return the image URL for frontend to access directly from NFS mount
    const imageUrl = `/nfs/images/stores/${storeId}.png`;
    
    // Publish Kafka event for store image upload
    await publishStoreEvent('store.image.uploaded', storeId, {
      imageUrl,
      filename,
      fileSize: req.file.size,
      mimeType: req.file.mimetype
    });
    
    res.json({
      message: 'Store image uploaded successfully',
      imageUrl: imageUrl,
      storeId: storeId
    });

  } catch (error) {
    console.error('Store image upload error:', error);
    
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'File size too large. Maximum 1MB allowed.' });
      }
      return res.status(400).json({ error: 'File upload error: ' + error.message });
    }
    
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete item images endpoint
app.delete('/item-images/:itemId', verifyAuth, async (req, res) => {
  try {
    const { itemId } = req.params;
    
    // Get store ID from JWT token (injected by API gateway as X-Store-ID header)
    const storeId = req.headers['x-store-id'] || req.headers['X-Store-ID'];
    
    if (!itemId) {
      return res.status(400).json({ error: 'Item ID is required' });
    }

    if (!storeId) {
      return res.status(400).json({ error: 'Store ID is required from authentication' });
    }

    // Path to the specific item image: /nfs/images/items/{store_uuid}/{item_uuid}.png
    const itemImagePath = path.join(NFS_MOUNT_PATH, 'images/items', storeId, `${itemId}.png`);
    
    try {
      // Check if file exists and delete it
      let deletedFile = null;
      try {
        await fs.access(itemImagePath);
        await fs.unlink(itemImagePath);
        deletedFile = {
          filename: `${itemId}.png`,
          path: `/nfs/images/items/${storeId}/${itemId}.png`
        };
      } catch (accessError) {
        if (accessError.code !== 'ENOENT') {
          throw accessError;
        }
      }
      
      // Publish Kafka event for image deletion
      await publishEvent('item.images.deleted', itemId, {
        deletedFile,
        storeId,
        deletedAt: new Date().toISOString()
      });
      
      if (deletedFile) {
        res.json({ message: 'Item image deleted successfully' });
      } else {
        res.json({ message: 'No image found for this item' });
      }
    } catch (error) {
      console.error('Failed to delete image:', error);
      res.status(500).json({ error: 'Failed to delete image' });
    }
  } catch (error) {
    console.error('Delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Images are served directly from NFS mount in frontend, no need for static serving here

const PORT = process.env.PORT || 3800;

app.listen(PORT, () => {
  console.log(`Upload service running on port ${PORT}`);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('Shutting down upload service...');
  try {
    await producer.disconnect();
    console.log('Kafka producer disconnected');
  } catch (error) {
    console.error('Error disconnecting Kafka producer:', error);
  }
  process.exit(0);
});

module.exports = app;

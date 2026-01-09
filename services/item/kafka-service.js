const { Kafka } = require('kafkajs');

// Event types for the item service
const EventTypes = {
  ITEM_CREATED: 'item.created',
  ITEM_UPDATED: 'item.updated',
  ITEM_DELETED: 'item.deleted',
  ITEM_VIEWED: 'item.viewed',
  ITEM_DETAILS_REQUESTED: 'item.details.requested',
  ITEM_DETAILS_RESPONSE: 'item.details.response',
  STORE_INFO_REQUESTED: 'store.info.requested',
  ITEM_STOCK_UPDATED: 'item.stock.updated',
  ITEM_IMAGE_UPLOADED: 'item.image.uploaded',
  ITEM_IMAGES_DELETED: 'item.images.deleted',
  ITEM_IMAGES_UPLOAD_REQUESTED: 'item.images.upload.requested',
  ITEM_IMAGES_UPLOADED: 'item.images.uploaded',
  ITEM_IMAGES_UPLOAD_FAILED: 'item.images.upload.failed',
  ITEM_IMAGES_UPDATED: 'item.images.updated',
  INVENTORY_LOW_STOCK: 'inventory.low.stock',
  INVENTORY_OUT_OF_STOCK: 'inventory.out.of.stock'
};

const Topics = {
  ITEM_EVENTS: 'sepetix.item.events',
  STORE_EVENTS: 'sepetix.store.events',
  REVIEW_REQUESTS: 'sepetix.review.requests',
  REVIEW_RESPONSES: 'sepetix.review.responses'
};

class ItemKafkaService {
  constructor() {
    this.kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID || 'item-service',
      brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    this.producer = this.kafka.producer();
    this.consumer = this.kafka.consumer({ groupId: 'item-service-group' });
    this.isInitialized = false;
  }

async initialize() {
    try {
      // --- FIX START: Add Admin Client to create topics ---
      const admin = this.kafka.admin();
      await admin.connect();
      console.log('Kafka Admin client connected');

      const topicsToCreate = [
        { topic: Topics.ITEM_EVENTS, numPartitions: 1, replicationFactor: 1 },
        { topic: 'sepetix.frontend.requests', numPartitions: 1, replicationFactor: 1 },
        { topic: 'sepetix.item.requests', numPartitions: 1, replicationFactor: 1 },
        { topic: 'sepetix.item.responses', numPartitions: 1, replicationFactor: 1 },
        { topic: 'sepetix.cart.events', numPartitions: 1, replicationFactor: 1 },
        { topic: Topics.REVIEW_RESPONSES, numPartitions: 1, replicationFactor: 1 }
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
        console.log('All required topics already exist.');
      }
      
      await admin.disconnect();
      console.log('Kafka Admin client disconnected');
      // --- FIX END ---
      
      await this.producer.connect();
      await this.consumer.connect();
      
      // Subscribe to topics
      await Promise.all([
        this.consumer.subscribe({ topic: Topics.ITEM_EVENTS, fromBeginning: false }),
        this.consumer.subscribe({ topic: 'sepetix.frontend.requests', fromBeginning: false }),
        this.consumer.subscribe({ topic: 'sepetix.item.requests', fromBeginning: false }),
        this.consumer.subscribe({ topic: 'sepetix.cart.events', fromBeginning: false }),
        this.consumer.subscribe({ topic: Topics.REVIEW_RESPONSES, fromBeginning: false })
      ]);
      
      // Start consuming messages
      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const event = JSON.parse(message.value.toString());
            console.log(`Received event from topic ${topic}:`, event.eventType || event.type);
            if (topic === 'sepetix.cart.events') {
              await this.handleCartEvent(event);
            } else {
              await this.handleEvent(event);
            }
          } catch (error) {
            console.error(`Error processing message from topic ${topic}:`, error);
          }
        },
      });
      
      this.isInitialized = true;
      console.log('Item Kafka service initialized successfully');
    } catch (error) {
      console.error('Failed to initialize Item Kafka service:', error);
      throw error;
    }
  }

  async publishItemCreated(itemId, itemData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: EventTypes.ITEM_CREATED,
        data: {
          itemId,
          ...itemData,
          createdAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: 'sepetix.item.events',
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Item created event published for item: ${itemId}`);
    } catch (error) {
      console.error('Failed to publish item created event:', error);
    }
  }

  async publishImageUploadRequest(itemId, uploadData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: EventTypes.ITEM_IMAGES_UPLOAD_REQUESTED,
        data: {
          itemId,
          ...uploadData,
          requestedAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: 'sepetix.item.events',
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }],
        maxSize: 10485760 // 10MB
      });
      
      console.log(`Image upload request published for item: ${itemId}`);
    } catch (error) {
      console.error('Failed to publish image upload request:', error);
    }
  }

  async handleEvent(event) {
    try {
      console.log(`Handling event: ${event.eventType || event.type}`);
      
      const eventType = event.eventType || event.type;

      switch (eventType) {
        case EventTypes.ITEM_DETAILS_REQUESTED:
          await this.handleItemDetailsRequest(event.data);
          break;
        case 'review.item.summary.response':
          await this.handleReviewSummaryResponse(event.data);
          break;
        case 'item.images.uploaded':
          await this.handleImagesUploaded(event.data);
          break;
        case 'item.images.upload.failed':
          await this.handleImageUploadFailed(event.data);
          break;
        default:
          console.log(`No handler for event type: ${eventType}`);
      }
    } catch (error) {
      console.error('Error handling event:', error);
    }
  }

  async handleCartEvent(event) {
    try {
      console.log('Processing cart event:', event.type, event);
      
      switch (event.type) {
        case 'cart.checkout':
          await this.handleCartCheckout(event.data);
          break;
        default:
          console.log('Unhandled cart event type in item-service:', event.type);
      }
    } catch (error)
    {
      console.error('Error handling cart event in item-service:', error);
    }
  }

  async handleCartCheckout(data) {
    try {
      console.log('Item service processing cart.checkout event:', data);
      const { items } = data;

      if (!items || !Array.isArray(items)) {
        console.error('Invalid cart.checkout event data: items missing or not an array');
        return;
      }

      // Import pool here to avoid circular dependency
      const { pool } = require('./app');
      const client = await pool.connect();

      try {
        // Use a transaction to ensure all stock updates succeed or fail together
        await client.query('BEGIN');

        for (const item of items) {
          const { id, quantity } = item;
          if (!id || !quantity) {
            console.warn('Skipping item in checkout event due to missing id or quantity:', item);
            continue;
          }

          const result = await client.query(
            'UPDATE items SET stock = stock - $1, updated_at = NOW() WHERE id = $2 AND stock >= $1 RETURNING id, stock, title',
            [quantity, id]
          );

          if (result.rowCount > 0) {
            const updatedItem = result.rows[0];
            const newStock = updatedItem.stock;
            console.log(`Stock for item ${updatedItem.title} (${id}) reduced by ${quantity}. New stock: ${newStock}`);
            
            // Publish events for stock updates and alerts
            await this.publishStockUpdated(id, {
              ...updatedItem,
              stockChange: -quantity,
              reason: 'sale',
            });
            await this.checkAndPublishStockAlerts(id, newStock);

          } else {
            // This case handles insufficient stock.
            // In a real-world scenario, this would trigger a compensating action
            // (e.g., another event to notify customer service or cancel the item from the order).
            console.error(`INSUFFICIENT STOCK or ITEM NOT FOUND for item ID ${id}. Could not reduce stock by ${quantity}.`);
            // We are not rolling back the transaction, allowing other items to be processed.
            // This is a business decision: fulfill what we can.
          }
        }

        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        console.error('DATABASE ERROR during stock reduction:', error);
        // Re-throw to indicate the event processing failed.
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('Failed to handle cart.checkout event:', error);
    }
  }

  pendingReviewSummary = new Map();

  async requestReviewSummary(itemId, timeoutMs = 800) {
    const requestId = `rev-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise(async (resolve) => {
      const timeout = setTimeout(() => {
        this.pendingReviewSummary.delete(requestId);
        resolve({ totalReviews: 0, averageRating: 0 });
      }, timeoutMs);
      this.pendingReviewSummary.set(requestId, (payload) => {
        clearTimeout(timeout);
        this.pendingReviewSummary.delete(requestId);
        resolve(payload);
      });
      try {
        await this.producer.send({
          topic: Topics.REVIEW_REQUESTS,
          messages: [{
            key: requestId,
            value: JSON.stringify({
              eventType: 'review.item.summary.requested',
              data: { requestId, itemId }
            })
          }]
        });
      } catch (_) {
        clearTimeout(timeout);
        this.pendingReviewSummary.delete(requestId);
        resolve({ totalReviews: 0, averageRating: 0 });
      }
    });
  }

  async handleReviewSummaryResponse(data) {
    const { requestId, totalReviews, averageRating } = data || {};
    const cb = requestId && this.pendingReviewSummary.get(requestId);
    if (cb) cb({ totalReviews, averageRating });
  }

  async handleImagesUploaded(data) {
    try {
      console.log(`Processing images uploaded for item: ${data.itemId}`);
      
      // Import pool here to avoid circular dependency
      const { pool } = require('./app');
      
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        
        // Insert all images into item_images table
        const imageInserts = [];
        let mainImageId = null;
        
        for (const image of data.images) {
          const result = await client.query(
            'INSERT INTO item_images (item_id, image_uuid, image_index) VALUES ($1, $2, $3) RETURNING id',
            [data.itemId, image.imageId, image.index]
          );
          
          imageInserts.push({
            id: result.rows[0].id,
            imageUuid: image.imageId,
            index: image.index
          });
          
          // Set main image ID
          if (image.index === 'main') {
            mainImageId = result.rows[0].id;
          }
        }
        
        // Update item with main image ID
        if (mainImageId) {
          await client.query(
            'UPDATE items SET main_image_id = $1, updated_at = NOW() WHERE id = $2',
            [mainImageId, data.itemId]
          );
        }
        
        await client.query('COMMIT');
        
        // Publish item images updated event
        await this.publishItemImagesUpdated(data.itemId, {
          itemId: data.itemId,
          mainImageId,
          imageCount: data.images.length,
          images: imageInserts
        });
        
        console.log(`Item ${data.itemId} updated with ${data.images.length} images`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('Failed to handle images uploaded event:', error);
    }
  }

  async handleImageUploadFailed(data) {
    try {
      console.log(`Processing image upload failure for item: ${data.itemId}`);
      
      // Log the failure for monitoring/alerting
      console.error(`Image upload failed for item ${data.itemId}: ${data.error}`);
      
      // Optionally, you could mark the item as having failed image processing
      // or send notifications to store owners
      
      // For now, just log it - the item exists but without images
      console.log(`Item ${data.itemId} created successfully but image processing failed`);
      
    } catch (error) {
      console.error('Failed to handle image upload failure event:', error);
    }
  }

  async handleItemDetailsRequest(data) {
    try {
      console.log(`Processing item details request for items:`, data.itemIds);
      
      // Import pool and helper functions here to avoid circular dependency
      const { pool } = require('./app');
      
      const client = await pool.connect();
      try {
        const itemDetails = [];
        
        for (const itemId of data.itemIds) {
          // Get item details (without store info since stores table is in a different service)
          const itemResult = await client.query(
            `SELECT i.id, i.store_id, i.title, i.description, i.price, i.discount_percentage, i.shipping_price, i.main_image_id, 
                    i.stock, i.category_id, i.rating_count, i.created_at, i.updated_at
             FROM items i 
             WHERE i.id = $1`,
            [itemId]
          );
          
          if (itemResult.rows.length > 0) {
            const item = itemResult.rows[0];
            
            // Get main image data if available
            let mainImageData = null;
            if (item.main_image_id) {
              try {
                const imageResult = await client.query(
                  'SELECT image_uuid FROM item_images WHERE id = $1',
                  [item.main_image_id]
                );
                if (imageResult.rows.length > 0) {
                  mainImageData = {
                    item_id: itemId,
                    image_uuid: imageResult.rows[0].image_uuid
                  };
                }
              } catch (error) {
                console.error(`Error fetching main image for item ${itemId}:`, error);
              }
            }
            item.main_image_data = mainImageData;
            
            // Get additional images
            const additionalImagesResult = await client.query(
              'SELECT image_uuid FROM item_images WHERE item_id = $1 AND id != $2 ORDER BY id',
              [itemId, item.main_image_id || '00000000-0000-0000-0000-000000000000']
            );
            
            item.additional_images = additionalImagesResult.rows.map(row => ({
              item_id: itemId,
              image_uuid: row.image_uuid
            }));

            // Fetch review summary quickly via Kafka bridge
            /* try {
              const summary = await this.requestReviewSummary(itemId, 1200);
              item.review_summary = summary;
            } catch (_) {
              item.review_summary = { totalReviews: 0, averageRating: 0 };
            } */
            
            itemDetails.push(item);
          }
        }
        
        // Publish response
        await this.publishItemDetailsResponse(data.requestId, data.requestedBy || 'unknown', itemDetails);
        
      } catch (error) {
        console.error('Database error fetching item details:', error);
        // Publish error response
        await this.publishItemDetailsResponse(data.requestId, data.requestedBy || 'unknown', [], error.message);
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('Failed to handle item details request:', error);
    }
  }

  async publishItemImagesUpdated(itemId, imageData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: 'item.images.updated',
        data: {
          itemId,
          updatedAt: new Date().toISOString(),
          ...imageData
        }
      };

      await this.producer.send({
        topic: 'sepetix.item.events',
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }]
      });

      console.log(`Item images updated event published for item: ${itemId}`);
    } catch (error) {
      console.error('Failed to publish item images updated event:', error);
    }
  }

  async publishItemDetailsResponse(requestId, userId, itemDetails, error = null) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: EventTypes.ITEM_DETAILS_RESPONSE,
        data: {
          requestId,
          userId,
          itemDetails,
          error,
          respondedAt: new Date().toISOString()
        }
      };

      await this.producer.send({
        topic: 'sepetix.item.responses',
        messages: [{
          key: requestId,
          value: JSON.stringify(event)
        }]
      });

      console.log(`Item details response published for request: ${requestId}, user: ${userId}, items: ${itemDetails.length}`);
    } catch (error) {
      console.error('Failed to publish item details response:', error);
    }
  }  async publishItemUpdated(itemId, itemData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: 'item.updated',
        data: {
          itemId,
          ...itemData,
          updatedAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: 'sepetix.item.events',
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Item updated event published for item: ${itemId}`);
    } catch (error) {
      console.error('Failed to publish item updated event:', error);
    }
  }

  async publishItemDeleted(itemId, itemData = {}) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: 'item.deleted',
        data: {
          itemId,
          ...itemData,
          deletedAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: 'sepetix.item.events',
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Item deleted event published for item: ${itemId}`);
    } catch (error) {
      console.error('Failed to publish item deleted event:', error);
    }
  }

  async publishStoreInfoRequest(itemId, storeId) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: EventTypes.STORE_INFO_REQUESTED,
        data: {
          itemId,
          storeId,
          requestedAt: new Date().toISOString(),
          correlationId: `${itemId}-${Date.now()}`
        }
      };
      
      await this.producer.send({
        topic: Topics.STORE_EVENTS,
        messages: [{
          key: storeId.toString(),
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Store info request published for item: ${itemId}, store: ${storeId}`);
    } catch (error) {
      console.error('Failed to publish store info request:', error);
    }
  }

  async publishItemViewed(itemId, viewData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: 'item.viewed',
        data: {
          itemId,
          viewedAt: new Date().toISOString(),
          ...viewData
        }
      };
      
      await this.producer.send({
        topic: 'sepetix.item.events',
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Item viewed event published for item: ${itemId}`);
    } catch (error) {
      console.error('Failed to publish item viewed event:', error);
    }
  }

  async publishStockUpdated(itemId, stockData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: 'item.stock.updated',
        data: {
          itemId,
          ...stockData,
          updatedAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: 'sepetix.item.events',
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Stock updated event published for item: ${itemId}`);
    } catch (error) {
      console.error('Failed to publish stock updated event:', error);
    }
  }

  async publishInventoryLowStock(itemId, stockData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: 'inventory.low.stock',
        data: {
          itemId,
          currentStock: stockData.currentStock,
          threshold: stockData.threshold || 10,
          alertLevel: 'warning',
          ...stockData,
          alertedAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: 'sepetix.item.events',
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Low stock alert published for item: ${itemId}`);
    } catch (error) {
      console.error('Failed to publish low stock alert:', error);
    }
  }

  async publishInventoryOutOfStock(itemId, stockData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: 'inventory.out.of.stock',
        data: {
          itemId,
          currentStock: 0,
          alertLevel: 'critical',
          ...stockData,
          alertedAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: 'sepetix.item.events',
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Out of stock alert published for item: ${itemId}`);
    } catch (error) {
      console.error('Failed to publish out of stock alert:', error);
    }
  }

  // Helper method to check stock levels and publish alerts
  async checkAndPublishStockAlerts(itemId, currentStock, previousStock = null) {
    const lowStockThreshold = 10; // This could be configurable per item

    // Only publish alerts if stock is decreasing or at critical levels
    if (currentStock <= 0) {
      await this.publishInventoryOutOfStock(itemId, { 
        currentStock, 
        previousStock,
        timestamp: new Date().toISOString()
      });
    } else if (currentStock <= lowStockThreshold && (previousStock === null || previousStock > lowStockThreshold)) {
      await this.publishInventoryLowStock(itemId, { 
        currentStock, 
        previousStock,
        threshold: lowStockThreshold,
        timestamp: new Date().toISOString()
      });
    }
  }

  async disconnect() {
    try {
      if (this.producer) {
        await this.producer.disconnect();
      }
      if (this.consumer) {
        await this.consumer.disconnect();
      }
      console.log('Item Kafka service disconnected successfully');
    } catch (error) {
      console.error('Error disconnecting Item Kafka service:', error);
    }
  }
}

module.exports = ItemKafkaService;

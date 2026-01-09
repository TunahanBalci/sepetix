const { Kafka } = require('kafkajs');

// Event types for store service
const EventTypes = {
  STORE_CREATED: 'store.created',
  STORE_UPDATED: 'store.updated',
  STORE_DELETED: 'store.deleted',
  STORE_VIEWED: 'store.viewed',
  STORE_ITEMS_VIEWED: 'store.items.viewed',
  STORE_ORDERS_VIEWED: 'store.orders.viewed',
  STORE_INFO_REQUESTED: 'store.info.requested',
  STORE_INFO_RECEIVED: 'store.info.received'
};

// Topics
const Topics = {
  STORE_EVENTS: 'sepetix.store.events',
  USER_EVENTS: 'user-events',
  ORDER_EVENTS: 'order-events',
  ITEM_EVENTS: 'sepetix.item.events'
};

// Helper function to create event structure
const createEvent = (eventType, userId, data) => {
  return {
    eventType,
    userId,
    data,
    timestamp: new Date().toISOString(),
    serviceId: 'store-service'
  };
};

// Helper function to create store-specific events
const createStoreEvent = (eventType, userId, storeData) => {
  return createEvent(eventType, userId, storeData);
};

class StoreKafkaService {
  constructor() {
    this.kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID || 'store-service',
      brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    this.producer = this.kafka.producer();
    this.consumer = this.kafka.consumer({ groupId: 'store-service-group' });
    this.isInitialized = false;
  }

  async initialize() {
    try {
      await this.producer.connect();
      await this.consumer.connect();
      
      // Subscribe to relevant topics
      await this.consumer.subscribe({ topic: Topics.STORE_EVENTS });
      await this.consumer.subscribe({ topic: Topics.USER_EVENTS });
      await this.consumer.subscribe({ topic: Topics.ORDER_EVENTS });
      await this.consumer.subscribe({ topic: Topics.ITEM_EVENTS });
      
      // Listen for user conversion events
      await this.setupConsumers();
      
      this.isInitialized = true;
      console.log('Store Kafka service initialized successfully');
    } catch (error) {
      console.error('Failed to initialize Store Kafka service:', error);
      throw error;
    }
  }

  async setupConsumers() {
    try {
      // Start consuming messages
      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          const messageValue = JSON.parse(message.value.toString());
          
          switch (topic) {
            case Topics.STORE_EVENTS:
              await this.handleStoreEvent(messageValue);
              break;
            case Topics.USER_EVENTS:
              await this.handleUserEvent(messageValue);
              break;
            case Topics.ORDER_EVENTS:
              await this.handleOrderEvent(messageValue);
              break;
            case Topics.ITEM_EVENTS:
              await this.handleItemEvent(messageValue);
              break;
            default:
              console.log(`Unknown topic: ${topic}`);
          }
        },
      });
    } catch (error) {
      console.error('Failed to setup Store Kafka consumers:', error);
    }
  }

  async handleStoreEvent(message) {
    try {
      console.log('Store service received store event:', message.eventType);
      const { eventType, data } = message;
      
      switch (eventType) {
        case EventTypes.STORE_INFO_REQUESTED:
          await this.handleStoreInfoRequested(data);
          break;
        default:
          console.log(`Unhandled store event type: ${eventType}`);
      }
    } catch (error) {
      console.error('Error handling store event:', error);
    }
  }

  async handleUserEvent(message) {
    try {
      console.log('Raw message received:', message);
      const { data, eventType } = message;
      console.log('Parsed data:', data, 'eventType:', eventType);
      
      switch (eventType) {
        case 'user.converted.to.store':
          console.log('Received user conversion event:', data);
          // Create store record when user converts to store
          await this.handleUserConvertedToStore(data);
          break;
        default:
          console.log('Ignoring event type:', eventType);
          break;
      }
    } catch (error) {
      console.error('Error handling user event in Store service:', error);
    }
  }

  async handleOrderEvent(message) {
    try {
      const { event, eventType } = message;
      console.log('Store service received order event:', eventType);
      
      // Handle order events for store analytics
      if (eventType === 'order.created') {
        await this.handleOrderCreated(event);
      } else if (eventType === 'order.completed') {
        await this.handleOrderCompleted(event);
      } else if (eventType === 'order.cancelled') {
        await this.handleOrderCancelled(event);
      }
    } catch (error) {
      console.error('Error handling order event:', error);
    }
  }

  async handleItemEvent(message) {
    try {
      const { eventType, data } = message;
      console.log('Store service received item event:', eventType);
      
      // Handle different item events
      switch (eventType) {
        case 'item.details.requested':
          await this.handleItemDetailsRequested(data);
          break;
        case 'item.created':
          await this.handleItemAdded(data);
          break;
        case 'item.deleted':
          await this.handleItemRemoved(data);
          break;
        default:
          console.log(`Unhandled item event type: ${eventType}`);
      }
    } catch (error) {
      console.error('Error handling item event:', error);
    }
  }

  async handleStoreEvent(message) {
    try {
      const { eventType, data } = message;
      console.log('Store service received store event:', eventType);
      
      // Handle different store events
      switch (eventType) {
        case 'store.image.uploaded':
          await this.handleStoreImageUploaded(data);
          break;
        case 'store.image.upload.failed':
          await this.handleStoreImageUploadFailed(data);
          break;
        default:
          console.log(`Unhandled store event type: ${eventType}`);
      }
    } catch (error) {
      console.error('Error handling store event:', error);
    }
  }

  async handleStoreInfoRequested(data) {
    try {
      console.log('Processing store info request:', data);
      const { storeId, correlationId, itemId } = data;
      
      if (!storeId) {
        console.warn('No store ID provided in store info request');
        return;
      }

      // Import pool here to avoid circular dependency
      const { pool } = require('./app');
      
      // Fetch store details from database
      const storeResult = await pool.query(
        `SELECT id, name as store_name, image_url as store_image_url, created_at, updated_at
         FROM stores WHERE id = $1`,
        [storeId]
      );

      let storeData = null;
      if (storeResult.rowCount > 0) {
        storeData = storeResult.rows[0];
        
        // Publish analytics event
        await this.publishStoreViewed(storeId, {
          correlationId,
          itemId,
          viewedAt: new Date().toISOString()
        });
      }

      // Publish store info response back to item service
      await this.publishStoreInfoReceived(correlationId, storeData);
      
      console.log(`Store info sent for store: ${storeId}, correlationId: ${correlationId}`);
    } catch (error) {
      console.error('Error handling store info request:', error);
      
      // Still publish response even if error occurred, but with null store data
      try {
        await this.publishStoreInfoReceived(data.correlationId, null);
      } catch (publishError) {
        console.error('Failed to publish error response:', publishError);
      }
    }
  }

  async handleItemDetailsRequested(data) {
    try {
      console.log('Processing item details request:', data);
      const { itemId, storeId, requestId, itemData } = data;
      
      if (!storeId) {
        console.warn('No store ID provided in item details request');
        return;
      }

      // Import pool here to avoid circular dependency
      const { pool } = require('./app');
      
      // Fetch store details from database
      const storeResult = await pool.query(
        `SELECT id, store_name, store_description, store_image_url, created_at, updated_at,
                contact_email, contact_phone, address_line1, address_line2, city, state, 
                postal_code, country, store_category
         FROM stores WHERE id = $1`,
        [storeId]
      );

      let storeData = null;
      if (storeResult.rowCount > 0) {
        storeData = storeResult.rows[0];
        
        // Publish analytics event
        await this.publishStoreViewed(storeId, {
          itemId,
          requestId,
          viewedAt: new Date().toISOString()
        });
      }

      // Publish enriched response back to item service
      await this.publishItemDetailsEnriched(itemId, requestId, storeData);
      
      console.log(`Store details sent for item: ${itemId}, store: ${storeId}`);
    } catch (error) {
      console.error('Error handling item details request:', error);
      
      // Still publish response even if error occurred, but with null store data
      try {
        await this.publishItemDetailsEnriched(data.itemId, data.requestId, null);
      } catch (publishError) {
        console.error('Failed to publish error response:', publishError);
      }
    }
  }

  async publishItemDetailsEnriched(itemId, requestId, storeData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: 'item.details.enriched',
        data: {
          itemId,
          requestId,
          store: storeData,
          enrichedAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: Topics.ITEM_EVENTS,
        messages: [{
          key: itemId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Item details enriched event published for item: ${itemId}, requestId: ${requestId}`);
    } catch (error) {
      console.error('Failed to publish item details enriched event:', error);
    }
  }

  async publishStoreInfoReceived(correlationId, storeData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: EventTypes.STORE_INFO_RECEIVED,
        data: {
          correlationId,
          storeData,
          receivedAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: Topics.ITEM_EVENTS,
        messages: [{
          key: correlationId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Store info received event published for correlationId: ${correlationId}`);
    } catch (error) {
      console.error('Failed to publish store info received event:', error);
    }
  }

  async publishStoreViewed(storeId, viewData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: EventTypes.STORE_VIEWED,
        data: {
          storeId,
          ...viewData,
          viewedAt: new Date().toISOString()
        }
      };
      
      await this.producer.send({
        topic: Topics.STORE_EVENTS,
        messages: [{
          key: storeId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Store viewed event published for store: ${storeId}`);
    } catch (error) {
      console.error('Failed to publish store viewed event:', error);
    }
  }

  async handleOrderCreated(orderData) {
    console.log('New order created for store:', orderData.storeId);
    // This could trigger store performance metrics updates
  }

  async handleOrderCompleted(orderData) {
    console.log('Order completed for store:', orderData.storeId);
    // This could update store revenue and performance metrics
  }

  async handleOrderCancelled(orderData) {
    console.log('Order cancelled for store:', orderData.storeId);
    // This could trigger store analytics for cancellation reasons
  }

  async handleItemAdded(itemData) {
    console.log('New item added to store:', itemData.storeId);
    // This could update store inventory metrics
  }

  async handleItemRemoved(itemData) {
    console.log('Item removed from store:', itemData.storeId);
    // This could update store inventory metrics
  }

  async handleLowStock(itemData) {
    console.log('Low stock alert for store item:', itemData.storeId);
    // This could trigger store owner notifications
  }

  async handleUserConvertedToStore(userData) {
    try {
      console.log('Processing user conversion to store:', userData);
      
      // We need access to the database pool - this should be passed to kafka service
      // For now, we'll need to import it
      const { getPool } = require('./app');
      
      // Check if store with this ID already exists
      const existingStore = await getPool().query('SELECT id FROM stores WHERE id = $1', [userData.storeId]);
      if (existingStore.rows.length > 0) {
        console.log('Store already exists for user:', userData.storeId);
        return;
      }
      
      // Create store record from user data
      const result = await getPool().query(
        'INSERT INTO stores (id, name, image_url, phone) VALUES ($1, $2, $3, $4) RETURNING id, name, image_url, phone, created_at, updated_at',
        [userData.storeId, userData.storeName, null, userData.storePhone] // image_url can be set later
      );
      
      const createdStore = result.rows[0];
      console.log('Store created from user conversion:', createdStore);
      
      // Publish store created event
      await this.publishStoreCreated(createdStore.id, {
        name: createdStore.name,
        image_url: createdStore.image_url,
        phone: createdStore.phone,
        created_at: createdStore.created_at
      });
      
    } catch (error) {
      console.error('Error handling user converted to store:', error);
    }
  }

  async handleStoreImageUploaded(data) {
    try {
      console.log('Processing store image upload event:', data);
      
      const { storeId, imageUrl } = data;
      
      if (!storeId || !imageUrl) {
        console.warn('Missing storeId or imageUrl in store image uploaded event');
        return;
      }

      // Update store image_url in database
      const { getPool } = require('./app');
      
      const result = await getPool().query(
        'UPDATE stores SET image_url = $1, updated_at = NOW() WHERE id = $2 RETURNING id, name, image_url, updated_at',
        [imageUrl, storeId]
      );

      if (result.rows.length === 0) {
        console.warn(`Store not found for image update: ${storeId}`);
        return;
      }

      const updatedStore = result.rows[0];
      console.log('Store image updated successfully:', updatedStore);

      // Publish store updated event
      await this.publishStoreUpdated(storeId, {
        updatedFields: ['image_url'],
        newData: {
          image_url: imageUrl
        },
        updated_at: updatedStore.updated_at
      });

    } catch (error) {
      console.error('Error handling store image uploaded:', error);
    }
  }

  async handleStoreImageUploadFailed(data) {
    try {
      console.log('Processing store image upload failed event:', data);
      
      // For now, just log the failure
      // In the future, we could implement retry logic or notify the store owner
      console.error(`Store image upload failed for store ${data.storeId}: ${data.error}`);
      
    } catch (error) {
      console.error('Error handling store image upload failed:', error);
    }
  }


  // Store lifecycle events
  async publishStoreCreated(storeId, storeData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createStoreEvent(EventTypes.STORE_CREATED, storeId, {
        storeId,
        name: storeData.name,
        imageUrl: storeData.image_url,
        createdAt: storeData.created_at,
        ...storeData
      });
      
      await this.producer.send({
        topic: Topics.STORE_EVENTS,
        messages: [
          {
            key: storeId,
            value: JSON.stringify(event)
          }
        ]
      });
      
      console.log(`Store created event published for store: ${storeId}`);
    } catch (error) {
      console.error('Failed to publish store created event:', error);
    }
  }

  async publishStoreUpdated(storeId, updateData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createStoreEvent(EventTypes.STORE_UPDATED, storeId, {
        storeId,
        updatedFields: updateData.updatedFields,
        previousData: updateData.previousData,
        newData: updateData.newData,
        updatedAt: updateData.updated_at,
        ...updateData
      });
      
      await this.producer.send({
        topic: Topics.STORE_EVENTS,
        messages: [
          {
            key: storeId,
            value: JSON.stringify(event)
          }
        ]
      });
      
      console.log(`Store updated event published for store: ${storeId}`);
    } catch (error) {
      console.error('Failed to publish store updated event:', error);
    }
  }
  
  async publishStoreDeleted(storeId, storeData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createStoreEvent(EventTypes.STORE_DELETED, storeId, {
        storeId,
        name: storeData.name,
        imageUrl: storeData.image_url,
        deletedAt: new Date().toISOString(),
        ...storeData
      });
      
      await this.producer.send({
        topic: Topics.STORE_EVENTS,
        messages: [
          {
            key: storeId,
            value: JSON.stringify(event)
          }
        ]
      });
      
      console.log(`Store deleted event published for store: ${storeId}`);
    } catch (error) {
      console.error('Failed to publish store deleted event:', error);
    }
  }

  async publishStoreAnalytics(eventType, analyticsData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping analytics publication');
      return;
    }

    try {
      const event = createEvent(eventType, analyticsData.storeId, analyticsData);
      
      await this.producer.send({
        topic: Topics.STORE_EVENTS,
        messages: [
          {
            key: analyticsData.storeId,
            value: JSON.stringify(event)
          }
        ]
      });
      
      console.log(`Store analytics event published: ${eventType} for store: ${analyticsData.storeId}`);
    } catch (error) {
      console.error('Failed to publish store analytics event:', error);
    }
  }

  async disconnect() {
    if (this.producer) {
      await this.producer.disconnect();
    }
    if (this.consumer) {
      await this.consumer.disconnect();
    }
  }
}

module.exports = StoreKafkaService;

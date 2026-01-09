const { Kafka } = require('kafkajs');

// Event types for the saved service
const EventTypes = {
  SAVED_ITEM_ADDED: 'saved.item.added',
  SAVED_ITEM_REMOVED: 'saved.item.removed',
  SAVED_TO_CART_MOVED: 'saved.to_cart.moved',
  SAVED_LIST_CLEARED: 'saved.list.cleared'
};

const Topics = {
  SAVED_EVENTS: 'sepetix.saved.events',
  CART_EVENTS: 'sepetix.cart.events',
  ITEM_EVENTS: 'sepetix.item.events',
  USER_EVENTS: 'sepetix.user.events'
};

class SavedKafkaService {
  constructor() {
    this.kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID || 'saved-service',
      brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    this.producer = this.kafka.producer();
    this.consumer = this.kafka.consumer({ groupId: 'saved-service-group' });
    this.isInitialized = false;
    this.pendingItemRequests = new Map(); // Store pending item detail requests
  }

  async initialize() {
    try {
      await this.producer.connect();
      await this.consumer.connect();
      
      // Subscribe to topics
      await Promise.all([
        this.consumer.subscribe({ topic: Topics.SAVED_EVENTS, fromBeginning: false }),
        this.consumer.subscribe({ topic: Topics.CART_EVENTS, fromBeginning: false }),
        this.consumer.subscribe({ topic: Topics.ITEM_EVENTS, fromBeginning: false }),
        this.consumer.subscribe({ topic: Topics.USER_EVENTS, fromBeginning: false }),
        this.consumer.subscribe({ topic: 'sepetix.item.responses', fromBeginning: false })
      ]);
      
      // Start consuming messages
      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const event = JSON.parse(message.value.toString());
            console.log('Received event in saved service:', topic, event.type || event.eventType);
            
            if (topic === 'sepetix.item.responses') {
              await this.handleItemResponse(event);
            } else {
              await this.handleEvent(topic, event);
            }
          } catch (error) {
            console.error('Error processing message in saved service:', error);
          }
        },
      });
      
      this.isInitialized = true;
      console.log('Saved Kafka service initialized successfully');
    } catch (error) {
      console.error('Failed to initialize Saved Kafka service:', error);
      throw error;
    }
  }

  async handleEvent(topic, event) {
    try {
      console.log('Processing saved event:', topic, event.type);
      
      switch (topic) {
        case Topics.SAVED_EVENTS:
          await this.handleSavedEvent(event);
          break;
        case Topics.CART_EVENTS:
          await this.handleCartEvent(event);
          break;
        case Topics.ITEM_EVENTS:
          await this.handleItemEvent(event);
          break;
        case Topics.USER_EVENTS:
          await this.handleUserEvent(event);
          break;
        default:
          console.log('Unhandled topic:', topic);
      }
    } catch (error) {
      console.error('Error handling saved event:', error);
    }
  }

  // Event handlers for different saved events
  async handleSavedEvent(event) {
    switch (event.type) {
      case EventTypes.SAVED_ITEM_ADDED:
        console.log('Saved item added:', event.data);
        break;
      case EventTypes.SAVED_ITEM_REMOVED:
        console.log('Saved item removed:', event.data);
        break;
      case EventTypes.SAVED_TO_CART_MOVED:
        console.log('Saved item moved to cart:', event.data);
        break;
      case EventTypes.SAVED_LIST_CLEARED:
        console.log('Saved list cleared:', event.data);
        break;
      default:
        console.log('Unhandled saved event type:', event.type);
    }
  }

  async handleCartEvent(event) {
    // Handle cart events for analytics (e.g., tracking saved-to-cart conversions)
    console.log('Cart event processed by saved service:', event.type);
  }

  async handleItemEvent(event) {
    // Handle item events (e.g., item deleted, remove from saved lists)
    console.log('Item event processed by saved service:', event.type);
  }

  async handleUserEvent(event) {
    // Handle user events (e.g., user deleted, clean up saved lists)
    console.log('User event processed by saved service:', event.type);
  }

  // Handle item detail responses from item service
  async handleItemResponse(event) {
    try {
      if (event.eventType === 'item.details.response') {
        const { requestId, itemDetails, error } = event.data;
        
        const pendingRequest = this.pendingItemRequests.get(requestId);
        if (pendingRequest) {
          if (error) {
            pendingRequest.reject(new Error(error));
          } else {
            pendingRequest.resolve(itemDetails);
          }
        }
      }
    } catch (error) {
      console.error('Error handling item response:', error);
    }
  }

  // Request item details from item service via Kafka
  async publishItemDetailsRequest(requestId, itemIds) {
    if (!this.isInitialized) {
      throw new Error('Kafka service not initialized');
    }

    try {
      const event = {
        eventType: 'item.details.requested',
        data: {
          requestId,
          itemIds,
          requestedBy: 'saved-service',
          requestedAt: new Date().toISOString()
        }
      };

      await this.producer.send({
        topic: 'sepetix.item.requests',
        messages: [{
          key: requestId,
          value: JSON.stringify(event)
        }]
      });

      console.log(`Item details request published for request ID: ${requestId}, items: ${itemIds.join(', ')}`);
    } catch (error) {
      console.error('Failed to publish item details request:', error);
      throw error;
    }
  }

  // Helper function to create saved events
  createSavedEvent(type, userId, data = {}) {
    return {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      userId,
      data,
      timestamp: new Date().toISOString(),
      source: 'saved-service'
    };
  }

  async publishSavedItemAdded(userId, savedData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createSavedEvent(EventTypes.SAVED_ITEM_ADDED, userId, {
        userId,
        itemId: savedData.item_id,
        addedAt: new Date().toISOString(),
        ...savedData
      });
      
      await this.producer.send({
        topic: Topics.SAVED_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Saved item added event published for user: ${userId}, item: ${savedData.item_id}`);
    } catch (error) {
      console.error('Failed to publish saved item added event:', error);
    }
  }

  async publishSavedItemRemoved(userId, savedData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createSavedEvent(EventTypes.SAVED_ITEM_REMOVED, userId, {
        userId,
        itemId: savedData.itemId,
        removedAt: new Date().toISOString(),
        ...savedData
      });
      
      await this.producer.send({
        topic: Topics.SAVED_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Saved item removed event published for user: ${userId}, item: ${savedData.itemId}`);
    } catch (error) {
      console.error('Failed to publish saved item removed event:', error);
    }
  }

  async publishSavedToCartMoved(userId, moveData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createSavedEvent(EventTypes.SAVED_TO_CART_MOVED, userId, {
        userId,
        itemId: moveData.itemId,
        quantity: moveData.quantity || 1,
        movedAt: new Date().toISOString(),
        ...moveData
      });
      
      // Publish to both saved and cart events for cross-service communication
      await Promise.all([
        this.producer.send({
          topic: Topics.SAVED_EVENTS,
          messages: [{
            key: userId,
            value: JSON.stringify(event)
          }]
        }),
        this.producer.send({
          topic: Topics.CART_EVENTS,
          messages: [{
            key: userId,
            value: JSON.stringify({
              ...event,
              type: 'cart.item.added.from_saved',
              source: 'saved-service'
            })
          }]
        })
      ]);
      
      console.log(`Saved to cart move event published for user: ${userId}, item: ${moveData.itemId}`);
    } catch (error) {
      console.error('Failed to publish saved to cart move event:', error);
    }
  }

  async publishSavedListCleared(userId, clearData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createSavedEvent(EventTypes.SAVED_LIST_CLEARED, userId, {
        userId,
        clearedItems: clearData.items || [],
        totalItems: clearData.totalItems || 0,
        clearReason: clearData.reason || 'user_action',
        clearedAt: new Date().toISOString(),
        ...clearData
      });
      
      await this.producer.send({
        topic: Topics.SAVED_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Saved list cleared event published for user: ${userId} (${clearData.totalItems || 0} items)`);
    } catch (error) {
      console.error('Failed to publish saved list cleared event:', error);
    }
  }

  // Legacy methods for backward compatibility with app.js
  async publishSavedListCreated(savedId, userData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createSavedEvent('saved.list.created', userData.userId, {
        savedId,
        userId: userData.userId,
        createdAt: new Date().toISOString(),
        ...userData
      });
      
      await this.producer.send({
        topic: Topics.SAVED_EVENTS,
        messages: [{
          key: userData.userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Saved list created event published for user: ${userData.userId}`);
    } catch (error) {
      console.error('Failed to publish saved list created event:', error);
    }
  }

  async publishItemSaved(savedItemId, savedData) {
    return this.publishSavedItemAdded(savedData.userId, {
      item_id: savedData.itemId,
      ...savedData
    });
  }

  async publishItemUnsaved(savedItemId, savedData) {
    return this.publishSavedItemRemoved(savedData.userId, savedData);
  }

  async publishItemMovedToCart(savedItemId, moveData) {
    return this.publishSavedToCartMoved(moveData.userId, moveData);
  }

  async publishSavedMetrics(userId, metricsData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createSavedEvent('saved.metrics', userId, {
        timestamp: new Date().toISOString(),
        ...metricsData
      });
      
      await this.producer.send({
        topic: Topics.SAVED_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Saved metrics event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish saved metrics event:', error);
    }
  }

  async publishSavedBehaviorAnalytics(userId, behaviorData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createSavedEvent('saved.behavior', userId, {
        timestamp: new Date().toISOString(),
        ...behaviorData
      });
      
      await this.producer.send({
        topic: Topics.SAVED_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Saved behavior analytics event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish saved behavior analytics event:', error);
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

module.exports = SavedKafkaService;

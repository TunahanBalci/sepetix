const { Kafka } = require('kafkajs');

// Event types for the cart service
const CartEventTypes = {
  CART_ITEM_ADDED: 'cart.item.added',
  CART_ITEM_UPDATED: 'cart.item.updated',
  CART_ITEM_REMOVED: 'cart.item.removed',
  CART_CLEARED: 'cart.cleared',
  CART_CHECKOUT: 'cart.checkout'
};

const Topics = {
  CART_EVENTS: 'sepetix.cart.events',
  SAVED_EVENTS: 'sepetix.saved.events',
  ITEM_EVENTS: 'sepetix.item.events',
  USER_EVENTS: 'sepetix.user.events'
};

class CartKafkaService {
  constructor() {
    this.kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID || 'cart-service',
      brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    this.producer = this.kafka.producer();
    this.consumer = this.kafka.consumer({ groupId: 'cart-service-group' });
    this.isInitialized = false;
    this.pendingItemRequests = new Map(); // Store pending item detail requests
  }

  async initialize() {
    try {
      await this.producer.connect();
      await this.consumer.connect();
      
      // Subscribe to topics
      await Promise.all([
        this.consumer.subscribe({ topic: Topics.CART_EVENTS, fromBeginning: false }),
        this.consumer.subscribe({ topic: 'sepetix.item.responses', fromBeginning: false })
      ]);
      
      // Start consuming messages
      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const event = JSON.parse(message.value.toString());
            console.log('Received event in cart service:', topic, event.eventType || event.type);
            
            if (topic === 'sepetix.item.responses') {
              await this.handleItemResponse(event);
            } else {
              await this.handleEvent(event);
            }
          } catch (error) {
            console.error('Error processing message in cart service:', error);
          }
        },
      });
      
      this.isInitialized = true;
      console.log('Cart Kafka service initialized successfully');
    } catch (error) {
      console.error('Failed to initialize Cart Kafka service:', error);
      throw error;
    }
  }

  async handleMessage({ topic, event }) {
    try {
      console.log('Received event in cart service:', topic, event.eventType || event.type);
      
      if (topic === 'sepetix.item.responses') {
        await this.handleItemResponse(event);
      } else {
        await this.handleEvent(event);
      }
    } catch (error) {
      console.error('Error processing message in cart service:', error);
    }
  }

  async handleEvent(event) {
    try {
      console.log('Processing cart event:', event.type, event);
      
      switch (event.type) {
        case CartEventTypes.CART_ITEM_ADDED:
          await this.handleCartItemAdded(event);
          break;
        case CartEventTypes.CART_ITEM_UPDATED:
          await this.handleCartItemUpdated(event);
          break;
        case CartEventTypes.CART_ITEM_REMOVED:
          await this.handleCartItemRemoved(event);
          break;
        case CartEventTypes.CART_CLEARED:
          await this.handleCartCleared(event);
          break;
        case CartEventTypes.CART_CHECKOUT:
          await this.handleCartCheckout(event);
          break;
        case 'cart.item.added.from_saved':
          await this.handleItemMovedFromSaved(event);
          break;
        default:
          console.log('Unhandled cart event type:', event.type);
      }
    } catch (error) {
      console.error('Error handling cart event:', error);
    }
  }

  // Event handlers for different cart events
  async handleCartItemAdded(event) {
    console.log('Cart item added:', event.data);
    // Handle cart item added logic here
  }

  async handleCartItemUpdated(event) {
    console.log('Cart item updated:', event.data);
    // Handle cart item updated logic here
  }

  async handleCartItemRemoved(event) {
    console.log('Cart item removed:', event.data);
    // Handle cart item removed logic here
  }

  async handleCartCleared(event) {
    console.log('Cart cleared:', event.data);
    // Handle cart cleared logic here
  }

  async handleCartCheckout(event) {
    console.log('Cart checkout:', event.data);
    // Handle cart checkout logic here
  }

  // Handle items moved from saved to cart
  async handleItemMovedFromSaved(event) {
    try {
      console.log('Processing item moved from saved to cart:', event.data);
      
      const { userId, itemId, quantity = 1 } = event.data;
      
      if (!userId || !itemId) {
        console.error('Invalid event data for item moved from saved:', event.data);
        return;
      }

      // Import pool here to avoid circular dependency
      const { pool } = require('./app');
      
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        // Get or create cart
        let cartResult = await client.query(
          'SELECT id FROM carts WHERE user_id = $1',
          [userId]
        );

        let cartId;
        if (cartResult.rowCount === 0) {
          cartResult = await client.query(
            'INSERT INTO carts (user_id) VALUES ($1) RETURNING id',
            [userId]
          );
        }
        cartId = cartResult.rows[0].id;

        // Check if item already exists in cart
        const existingItem = await client.query(
          'SELECT id, quantity FROM cart_items WHERE cart_id = $1 AND item_id = $2',
          [cartId, itemId]
        );

        if (existingItem.rowCount > 0) {
          // Update existing item quantity
          const newQuantity = existingItem.rows[0].quantity + quantity;
          await client.query(
            'UPDATE cart_items SET quantity = $1 WHERE id = $2',
            [newQuantity, existingItem.rows[0].id]
          );
          
          console.log(`Updated existing cart item quantity: ${existingItem.rows[0].quantity} + ${quantity} = ${newQuantity}`);
        } else {
          // Insert new item
          await client.query(
            'INSERT INTO cart_items (cart_id, item_id, quantity) VALUES ($1, $2, $3)',
            [cartId, itemId, quantity]
          );
          
          console.log(`Added new item to cart: ${itemId} with quantity ${quantity}`);
        }

        await client.query('COMMIT');
        console.log(`Successfully processed item moved from saved to cart: user=${userId}, item=${itemId}, quantity=${quantity}`);
        
      } catch (dbError) {
        await client.query('ROLLBACK');
        console.error('Database error processing item moved from saved:', dbError);
      } finally {
        client.release();
      }
      
    } catch (error) {
      console.error('Error handling item moved from saved to cart:', error);
    }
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
          requestedBy: 'cart-service',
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

  // Helper function to create cart events
  createCartEvent(type, userId, data = {}) {
    return {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      userId,
      data,
      timestamp: new Date().toISOString(),
      source: 'cart-service'
    };
  }

  async publishCartItemAdded(userId, cartData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createCartEvent(CartEventTypes.CART_ITEM_ADDED, userId, {
        userId,
        itemId: cartData.item_id,
        quantity: cartData.quantity,
        action: cartData.isUpdate ? 'quantity_updated' : 'item_added',
        addedAt: new Date().toISOString(),
        ...cartData
      });
      
      await this.producer.send({
        topic: Topics.CART_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Cart item added event published for user: ${userId}, item: ${cartData.item_id}`);
    } catch (error) {
      console.error('Failed to publish cart item added event:', error);
    }
  }

  async publishCartItemRemoved(userId, cartData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createCartEvent(CartEventTypes.CART_ITEM_REMOVED, userId, {
        userId,
        itemId: cartData.itemId,
        removedAt: new Date().toISOString(),
        ...cartData
      });
      
      await this.producer.send({
        topic: Topics.CART_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Cart item removed event published for user: ${userId}, item: ${cartData.itemId}`);
    } catch (error) {
      console.error('Failed to publish cart item removed event:', error);
    }
  }

  async publishCartItemUpdated(userId, cartData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createCartEvent(CartEventTypes.CART_ITEM_UPDATED, userId, {
        userId,
        itemId: cartData.item_id,
        previousQuantity: cartData.previousQuantity,
        newQuantity: cartData.quantity,
        quantityChange: cartData.quantity - (cartData.previousQuantity || 0),
        updatedAt: new Date().toISOString(),
        ...cartData
      });
      
      await this.producer.send({
        topic: Topics.CART_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Cart item updated event published for user: ${userId}, item: ${cartData.item_id}`);
    } catch (error) {
      console.error('Failed to publish cart item updated event:', error);
    }
  }

  async publishCartCleared(userId, cartData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createCartEvent(CartEventTypes.CART_CLEARED, userId, {
        userId,
        clearedItems: cartData.items || [],
        totalItems: cartData.totalItems || 0,
        clearReason: cartData.reason || 'checkout',
        clearedAt: new Date().toISOString(),
        ...cartData
      });
      
      await this.producer.send({
        topic: Topics.CART_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Cart cleared event published for user: ${userId} (${cartData.totalItems || 0} items)`);
    } catch (error) {
      console.error('Failed to publish cart cleared event:', error);
    }
  }

  async publishCartCheckout(userId, cartData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createCartEvent(CartEventTypes.CART_CHECKOUT, userId, {
        userId,
        checkoutItems: cartData.items || [],
        totalItems: cartData.totalItems || 0,
        totalAmount: cartData.totalAmount || 0,
        checkoutAt: new Date().toISOString(),
        ...cartData
      });
      
      await this.producer.send({
        topic: Topics.CART_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Cart checkout event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish cart checkout event:', error);
    }
  }

  async publishCartViewed(userId, cartData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createCartEvent('cart.viewed', userId, {
        userId,
        totalItems: cartData.total_items || 0,
        cartId: cartData.cartId,
        viewedAt: new Date().toISOString(),
        ...cartData
      });
      
      await this.producer.send({
        topic: Topics.CART_EVENTS,
        messages: [{
          key: userId,
          value: JSON.stringify(event)
        }]
      });
      
      console.log(`Cart viewed event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish cart viewed event:', error);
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

module.exports = CartKafkaService;

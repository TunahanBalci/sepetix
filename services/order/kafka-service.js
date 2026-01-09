const { Kafka } = require('kafkajs');

// Event types for the order service
const OrderEventTypes = {
  ORDER_CREATED: 'order.created',
  ORDER_UPDATED: 'order.updated',
  ORDER_STATUS_CHANGED: 'order.status.changed',
  ORDER_COMPLETED: 'order.completed',
  ORDER_CANCELLED: 'order.cancelled',
  CHECKOUT_REQUESTED: 'checkout.requested'
};

const Topics = {
  ORDER_EVENTS: 'sepetix.order.events',
  CART_EVENTS: 'sepetix.cart.events',
  ITEM_EVENTS: 'sepetix.item.events',
  USER_EVENTS: 'sepetix.user.events',
  STORE_EVENTS: 'sepetix.store.events'
};

class OrderKafkaService {
  constructor(pool) {
    this.kafka = new Kafka({
      clientId: 'order-service',
            brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    this.consumer = null;
    this.producer = null;
  this.pendingItemRequests = new Map(); // Store pending item requests
  this.pendingStoreRequests = new Map(); // Store pending store info requests
    this.pool = pool; // Database pool for order creation
    this.isInitialized = false;
    this.topics = [
      'sepetix.order.events',
      'sepetix.cart.events',
      'sepetix.item.events',
      'sepetix.user.events',
      'sepetix.item.responses',
      'sepetix.item.requests',
      'sepetix.store.events',
    ];
  }

  // Public helper to request item details and await the response
  async requestItemDetails(itemIds, timeoutMs = 8000) {
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      return [];
    }

    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const resultPromise = new Promise((resolve, reject) => {
      // Store resolvers to be invoked by handleItemResponse
      this.pendingItemRequests.set(requestId, { resolve, reject });

      // Timeout fallback
      setTimeout(() => {
        if (this.pendingItemRequests.has(requestId)) {
          this.pendingItemRequests.delete(requestId);
          reject(new Error('Item details request timed out'));
        }
      }, timeoutMs);
    });

    // Fire the request
    await this.publishItemDetailsRequest(requestId, itemIds);

    // Await response
    return resultPromise;
  }

  async initialize() {
    try {
  this.producer = this.kafka.producer();
  this.consumer = this.kafka.consumer({ groupId: 'order-service-group' });

  // Ensure topics exist before subscribing to avoid UNKNOWN_TOPIC_OR_PARTITION
  await this.ensureTopics();

  await this.producer.connect();
  await this.consumer.connect();

  // Subscribe to topics
  await this.consumer.subscribe({ topic: Topics.ORDER_EVENTS, fromBeginning: false });
  await this.consumer.subscribe({ topic: Topics.CART_EVENTS, fromBeginning: false });
  await this.consumer.subscribe({ topic: Topics.ITEM_EVENTS, fromBeginning: false });
  await this.consumer.subscribe({ topic: Topics.USER_EVENTS, fromBeginning: false });
  await this.consumer.subscribe({ topic: 'sepetix.item.responses', fromBeginning: false });

  // Start consuming messages
  await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const event = JSON.parse(message.value.toString());
            console.log('Received event in order service:', topic, event.type || event.eventType);
            
            if (topic === 'sepetix.item.responses') {
              await this.handleItemResponse(event);
            } else if (topic === Topics.CART_EVENTS) {
              await this.handleCartEvent(event);
            } else {
              await this.handleEvent(event);
            }
          } catch (error) {
            console.error('Error parsing message in order service:', error);
          }
        },
      });
      
      this.isInitialized = true;
      console.log('Order Kafka service initialized successfully');
    } catch (error) {
      console.error('Failed to initialize Order Kafka service:', error);
      // Retry once after attempting to (re)create topics
      try {
        console.warn('Retrying Kafka initialization after ensuring topics...');
        await this.ensureTopics();
        await this.producer?.disconnect().catch(() => {});
        await this.consumer?.disconnect().catch(() => {});
        this.producer = this.kafka.producer();
        this.consumer = this.kafka.consumer({ groupId: 'order-service-group' });
        await this.producer.connect();
        await this.consumer.connect();
        await this.consumer.subscribe({ topic: Topics.ORDER_EVENTS, fromBeginning: false });
        await this.consumer.subscribe({ topic: Topics.CART_EVENTS, fromBeginning: false });
        await this.consumer.subscribe({ topic: Topics.ITEM_EVENTS, fromBeginning: false });
        await this.consumer.subscribe({ topic: Topics.USER_EVENTS, fromBeginning: false });
        await this.consumer.subscribe({ topic: 'sepetix.item.responses', fromBeginning: false });
        await this.consumer.run({
          eachMessage: async ({ topic, partition, message }) => {
            try {
              const event = JSON.parse(message.value.toString());
              console.log('Received event in order service:', topic, event.type || event.eventType);
              if (topic === 'sepetix.item.responses') {
                await this.handleItemResponse(event);
              } else if (topic === Topics.CART_EVENTS) {
                await this.handleCartEvent(event);
              } else {
                await this.handleEvent(event);
              }
            } catch (err2) {
              console.error('Error parsing message in order service:', err2);
            }
          },
        });
        this.isInitialized = true;
        console.log('Order Kafka service initialized successfully on retry');
      } catch (retryErr) {
        console.error('Retry initialization failed for Order Kafka service:', retryErr);
        throw retryErr;
      }
    }
  }

  async ensureTopics() {
    const admin = this.kafka.admin();
    try {
      await admin.connect();
      const meta = await admin.fetchTopicMetadata();
      const existing = new Set(meta.topics.map(t => t.name));
      const missing = this.topics.filter(t => !existing.has(t));
      if (missing.length > 0) {
        console.log('Creating missing Kafka topics:', missing);
        await admin.createTopics({
          validateOnly: false,
          waitForLeaders: true,
          topics: missing.map(name => ({ topic: name, numPartitions: 1, replicationFactor: 1 })),
        });
      }
    } catch (err) {
      console.warn('ensureTopics encountered an error (continuing):', err.message || err);
    } finally {
      try { await admin.disconnect(); } catch (_) {}
    }
  }

  async handleMessage({ topic, event }) {
    try {
      console.log('Processing order message:', topic, event.type || event.eventType);
      
      if (topic === 'sepetix.item.responses') {
        await this.handleItemResponse(event);
      } else if (topic === Topics.CART_EVENTS) {
        await this.handleCartEvent(event);
      } else {
        await this.handleEvent(event);
      }
    } catch (error) {
      console.error('Error processing message in order service:', error);
    }
  }

  async handleEvent(event) {
    try {
      console.log('Processing order event:', event.type, event);
      
      // Two styles possible: event.type or event.eventType
      const evtType = event.type || event.eventType;
      switch (evtType) {
        case 'user.deleted':
          await this.handleUserDeleted(event.data);
          break;
        case 'item.deleted':
          await this.handleItemDeleted(event.data);
          break;
        case 'store.info.received': {
          const correlationId = event.data?.correlationId;
          const storeData = event.data?.storeData || event.data?.store || null;
          if (correlationId && this.pendingStoreRequests.has(correlationId)) {
            const { resolve } = this.pendingStoreRequests.get(correlationId);
            this.pendingStoreRequests.delete(correlationId);
            if (storeData) {
              // Normalize field names
              const normalized = {
                id: storeData.id,
                name: storeData.name || storeData.store_name,
                image_url: storeData.image_url || storeData.store_image_url,
              };
              resolve(normalized);
            } else {
              resolve(null);
            }
          }
          break;
        }
        default:
          console.log('Unhandled event type:', event.type);
      }
    } catch (error) {
      console.error('Error handling order event:', error);
    }
  }

  async handleCartEvent(event) {
    try {
      console.log('Processing cart event:', event.type, event);
      
      switch (event.type) {
        case 'cart.checkout':
          await this.handleCartCheckout(event);
          break;
        case 'cart.cleared':
          // No-op for order service; cart cleared after checkout or manual clear
          console.log('Cart cleared event received (noop in order service).');
          break;
        case 'cart.viewed':
          // Observability only
          console.log('Cart viewed event received (ignored by order service).');
          break;
        default:
          console.log('Unhandled cart event type:', event.type);
      }
    } catch (error) {
      console.error('Error handling cart event:', error);
    }
  }

  async handleCartEvent(event) {
    try {
      console.log('Processing cart event:', event.type);
      
      switch (event.type) {
        case 'cart.checkout':
          // This is the trigger to create a new order
          await this.createOrderFromCheckoutEvent(event.data);
          break;
        default:
          console.log(`Unhandled cart event type in order-service: ${event.type}`);
      }
    } catch (error) {
      console.error('Error handling cart event in order-service:', error);
    }
  }

  // Handle item detail responses from item service
  async handleItemResponse(event) {
    try {
      // Support both envelope styles
      const isEnveloped = !!event.eventType;
      const requestId = isEnveloped ? event.data?.requestId : event.requestId;
      const items = isEnveloped ? event.data?.itemDetails : (event.items || event.itemDetails);
      if (requestId && this.pendingItemRequests.has(requestId)) {
        const { resolve, reject } = this.pendingItemRequests.get(requestId);
        this.pendingItemRequests.delete(requestId);
        if (isEnveloped && event.data?.error) {
          reject(new Error(event.data.error));
        } else {
          resolve(items || []);
        }
      }
    } catch (error) {
      console.error('Error handling item response:', error);
    }
  }

  // Request item details from item service via Kafka
  async publishItemDetailsRequest(requestId, itemIds) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping item details request');
      return [];
    }

    try {
      const event = {
        eventType: 'item.details.requested',
        data: {
          requestId,
          itemIds,
          requestedBy: 'order-service',
          requestedAt: new Date().toISOString(),
        }
      };

      await this.producer.send({
        topic: 'sepetix.item.requests',
        messages: [{ key: requestId, value: JSON.stringify(event) }]
      });

      console.log('Published item details request:', requestId);
    } catch (error) {
      console.error('Error publishing item details request:', error);
    }
  }

  // Request store info from store service via Kafka; returns array of store objects
  async requestStoreInfo(storeIds, timeoutMs = 6000) {
    if (!Array.isArray(storeIds) || storeIds.length === 0) return [];
    const uniqueIds = Array.from(new Set(storeIds));
    const promises = uniqueIds.map((storeId) => this.requestSingleStoreInfo(storeId, timeoutMs));
    const results = await Promise.allSettled(promises);
    const stores = results
      .map((r) => (r.status === 'fulfilled' ? r.value : null))
      .filter(Boolean);
    return stores;
  }

  async requestSingleStoreInfo(storeId, timeoutMs = 6000) {
    const correlationId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const resultPromise = new Promise((resolve, reject) => {
      this.pendingStoreRequests.set(correlationId, { resolve, reject });
      setTimeout(() => {
        if (this.pendingStoreRequests.has(correlationId)) {
          this.pendingStoreRequests.delete(correlationId);
          reject(new Error('Store info request timed out'));
        }
      }, timeoutMs);
    });

    try {
      const event = {
        eventType: 'store.info.requested',
        data: {
          storeId,
          correlationId,
          requestedBy: 'order-service',
          requestedAt: new Date().toISOString(),
        },
      };
      await this.producer.send({
        topic: Topics.STORE_EVENTS,
        messages: [{ key: storeId, value: JSON.stringify(event) }],
      });
    } catch (err) {
      console.error('Error publishing store info request:', err);
    }

    return resultPromise;
  }

  async handleUserDeleted(userData) {
    console.log('User deleted, checking for active orders:', userData.userId);
    // This could trigger order cancellation or transfer logic
  }

  async handleItemDeleted(itemData) {
    console.log('Item deleted, checking for pending orders:', itemData.itemId);
    // This could trigger order updates or cancellations
  }

    async createOrderFromCheckoutEvent(data) {
    console.log('Creating order from checkout event:', data);
    const { user_id, store_id, items, totalAmount } = data;

    if (!user_id || !store_id || !Array.isArray(items) || items.length === 0) {
      console.error('Invalid cart.checkout event data received. Aborting order creation.', data);
      return;
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Create the main order record
      const orderResult = await client.query(
        `INSERT INTO orders (user_id, store_id, price) VALUES ($1, $2, $3) RETURNING *`,
        [user_id, store_id, totalAmount]
      );
      const order = orderResult.rows[0];
      const orderId = order.id;

      // 2. Get the ID for the initial 'Created' status
      let statusRes = await client.query('SELECT id FROM status WHERE name = $1', ['Created']);
      if (statusRes.rowCount === 0) {
        statusRes = await client.query('INSERT INTO status (name) VALUES ($1) RETURNING id', ['Created']);
      }
      const createdStatusId = statusRes.rows[0].id;

      // 3. Loop through items and create records for order history
      for (const item of items) {
        // Use item.item_id for linking, and item.id for the historical record
        const itemIdForHistory = item.id; // This is the cart_item.id
        const actualItemId = item.item_id; // This is the items.id

        // Upsert item details into our local 'items' table for historical data integrity
        await client.query(
          `INSERT INTO items (id, name, quantity, price) VALUES ($1, $2, $3, $4) 
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, quantity = EXCLUDED.quantity, price = EXCLUDED.price`,
          [actualItemId, item.name, item.quantity, item.price]
        );

        // Link the item to the order in the 'order_items' join table
        await client.query(
          'INSERT INTO order_items (order_id, item_id, status_id, store_id) VALUES ($1, $2, $3, $4)',
          [orderId, actualItemId, createdStatusId, store_id]
        );
      }

      // 4. Set the initial overall status for the order
      await client.query(
        'INSERT INTO order_status (order_id, status_id) VALUES ($1, $2)',
        [orderId, createdStatusId]
      );

      await client.query('COMMIT');

      console.log(`Successfully created order ${orderId} for user ${user_id}`);

      // 5. Publish an 'order.created' event to notify other services
      await this.publishOrderCreated({
        orderId,
        userId: user_id,
        storeId: store_id,
        status: 'Created',
        totalAmount,
        items,
        createdAt: order.created_at,
      });

      // 6. Publish a 'cart.clear' event to empty the user's cart
      await this.publishCartClear(user_id);

    } catch (error) {
      await client.query('ROLLBACK');
      console.error(`DATABASE ERROR: Failed to create order for user ${user_id}.`, error);
    } finally {
      client.release();
    }
  }

  async publishCartClear(userId) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping cart.clear event');
      return;
    }
    try {
      const event = {
        type: 'cart.clear',
        userId: userId,
        timestamp: new Date().toISOString(),
        source: 'order-service'
      };
      await this.producer.send({
        topic: Topics.CART_EVENTS,
        messages: [{ key: userId, value: JSON.stringify(event) }]
      });
      console.log(`Published 'cart.clear' event for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish cart clear event:', error);
    }
  }
  
  // Helper function to create order events
  createOrderEvent(type, userId, data = {}) {
    return {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      userId,
      data,
      timestamp: new Date().toISOString(),
      source: 'order-service'
    };
  }

  async publishOrderCreated(orderData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }
    try {
      const event = this.createOrderEvent(OrderEventTypes.ORDER_CREATED, orderData.userId, orderData);
      await this.producer.send({
        topic: Topics.ORDER_EVENTS,
        messages: [{ key: orderData.orderId, value: JSON.stringify(event) }]
      });
      console.log(`Published 'order.created' event for order: ${orderData.orderId}`);
    } catch (error) {
      console.error('Failed to publish order created event:', error);
    }
  }

  async publishOrderUpdated(orderId, updateData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createOrderEvent(OrderEventTypes.ORDER_UPDATED, updateData.userId, {
        orderId,
        status: updateData.status,
        updatedAt: new Date().toISOString(),
        previousStatus: updateData.previousStatus,
        ...updateData
      });
      
      await this.producer.send({
        topic: Topics.ORDER_EVENTS,
        messages: [{ value: JSON.stringify(event) }]
      });
      
      console.log(`Order updated event published for order: ${orderId}`);
    } catch (error) {
      console.error('Failed to publish order updated event:', error);
    }
  }

  async publishOrderStatusChanged(orderId, statusData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createOrderEvent(OrderEventTypes.ORDER_STATUS_CHANGED, statusData.userId, {
        orderId,
        newStatus: statusData.newStatus,
        previousStatus: statusData.previousStatus,
        changedAt: new Date().toISOString(),
        changedBy: statusData.changedBy || 'system',
        reason: statusData.reason,
        ...statusData
      });
      
      await this.producer.send({
        topic: Topics.ORDER_EVENTS,
        messages: [{ value: JSON.stringify(event) }]
      });
      
      console.log(`Order status changed event published: ${orderId} -> ${statusData.newStatus}`);
    } catch (error) {
      console.error('Failed to publish order status changed event:', error);
    }
  }

  async publishOrderCompleted(orderId, orderData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createOrderEvent(OrderEventTypes.ORDER_COMPLETED, orderData.userId, {
        orderId,
        userId: orderData.userId,
        storeId: orderData.storeId,
        totalAmount: orderData.totalAmount,
        completedAt: new Date().toISOString(),
        ...orderData
      });
      
      await this.producer.send({
        topic: Topics.ORDER_EVENTS,
        messages: [{ value: JSON.stringify(event) }]
      });
      
      console.log(`Order completed event published for order: ${orderId}`);
    } catch (error) {
      console.error('Failed to publish order completed event:', error);
    }
  }

  async publishOrderCancelled(orderId, orderData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = this.createOrderEvent(OrderEventTypes.ORDER_CANCELLED, orderData.userId, {
        orderId,
        userId: orderData.userId,
        reason: orderData.reason,
        cancelledAt: new Date().toISOString(),
        ...orderData
      });
      
      await this.producer.send({
        topic: Topics.ORDER_EVENTS,
        messages: [{ value: JSON.stringify(event) }]
      });
      
      console.log(`Order cancelled event published for order: ${orderId}`);
    } catch (error) {
      console.error('Failed to publish order cancelled event:', error);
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

module.exports = OrderKafkaService;

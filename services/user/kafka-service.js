const { Kafka } = require('kafkajs');

// Event types for user service
const EventTypes = {
  USER_CREATED: 'user.created',
  USER_REGISTERED: 'user.registered',
  USER_UPDATED: 'user.updated',
  USER_DELETED: 'user.deleted',
  USER_PROFILE_VIEWED: 'user.profile.viewed',
  USER_ADDRESS_CREATED: 'user.address.created',
  USER_ADDRESS_UPDATED: 'user.address.updated',
  USER_ADDRESS_DELETED: 'user.address.deleted',
  USER_ADDRESSES_VIEWED: 'user.addresses.viewed',
  USER_CONVERTED_TO_STORE: 'user.converted.to.store'
};

// Topics
const Topics = {
  USER_EVENTS: 'user-events',
  ORDER_EVENTS: 'order-events',
  REVIEW_EVENTS: 'review-events',
  CART_EVENTS: 'cart-events',
  AUTH_EVENTS: 'auth-events'
};

// Helper function to create event structure
const createEvent = (eventType, userId, data) => {
  return {
    eventType,
    userId,
    data,
    timestamp: new Date().toISOString(),
    service: 'user-service'
  };
};

class UserKafkaService {
  constructor(pool = null) {
    this.kafka = new Kafka({
      clientId: 'user-service',
            brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    
    this.producer = this.kafka.producer();
    this.consumer = this.kafka.consumer({ groupId: 'user-service-group' });
    this.pool = pool; // Database pool for user creation
    this.isInitialized = false;
  }

  async initialize() {
    try {
      await this.producer.connect();
      await this.consumer.connect();
      console.log('User Kafka service connected');

      // Subscribe to user events from auth service to handle user registration
      await this.consumer.subscribe({ topic: 'sepetix.user.events', fromBeginning: false });
      // Listen for cross-service user profile requests
      await this.consumer.subscribe({ topic: 'sepetix.user.requests', fromBeginning: false });
      
      // Subscribe to other relevant topics for user analytics
      await this.consumer.subscribe({ topic: 'sepetix.order.events', fromBeginning: false });
      await this.consumer.subscribe({ topic: 'sepetix.review.events', fromBeginning: false });
      await this.consumer.subscribe({ topic: 'sepetix.cart.events', fromBeginning: false });
      await this.consumer.subscribe({ topic: 'sepetix.auth.events', fromBeginning: false });

      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const event = JSON.parse(message.value.toString());
            console.log(`Received event from ${topic}:`, event.eventType);
            
            switch (topic) {
              case 'sepetix.user.events':
                await this.handleUserEvent(event);
                break;
              case 'sepetix.user.requests':
                await this.handleUserRequest(event);
                break;
              case 'sepetix.order.events':
                await this.handleOrderEvent(event);
                break;
              case 'sepetix.review.events':
                await this.handleReviewEvent(event);
                break;
              case 'sepetix.cart.events':
                await this.handleCartEvent(event);
                break;
              case 'sepetix.auth.events':
                if (event.eventType === 'USER_REGISTERED') {
                  await this.handleUserEvent(event);
                } else {
                  await this.handleAuthEvent(event);
                }
                break;
            }
          } catch (error) {
            console.error('Error processing message:', error);
          }
        },
      });

      this.isInitialized = true;
      console.log('User service subscribed to user, order, review, cart, and auth events');
    } catch (error) {
      console.error('Failed to initialize User Kafka service:', error);
      throw error;
    }
  }

  async handleUserRequest(event) {
    try {
      if ((event.eventType || '').toLowerCase() !== 'user.profile.requested') return;
      const { requestId, userIds } = event.data || {};
      if (!requestId || !Array.isArray(userIds) || userIds.length === 0) return;

      // Lazy-load pool to avoid circular deps
      const { pool } = require('./app');
      const unique = Array.from(new Set(userIds));
      const users = [];
      for (const uid of unique) {
        try {
          const res = await pool.query('SELECT id, name, surname, email FROM users WHERE id = $1', [uid]);
          if (res.rowCount > 0) {
            const row = res.rows[0];
            const displayName = row.name && row.name.trim().length > 0
              ? `${row.name}${row.surname ? ' ' + row.surname : ''}`.trim()
              : (row.email ? row.email.split('@')[0] : 'User');
            users.push({ id: row.id, name: displayName });
          }
        } catch (_) {}
      }

      const response = {
        eventType: 'user.profile.response',
        data: { requestId, users }
      };

      await this.producer.send({
        topic: 'sepetix.user.responses',
        messages: [{ key: requestId, value: JSON.stringify(response) }]
      });
    } catch (err) {
      console.error('UserService handleUserRequest error:', err);
    }
  }

  // Handle user events from auth service
  async handleUserEvent(event) {
    try {
      if (event.eventType === 'USER_REGISTERED') {
        console.log(`Processing user registration event for user: ${event.data.userId}`);
        await this.createUserFromRegistration(event.data);
      }
    } catch (error) {
      console.error('Error handling user event:', error);
    }
  }

  // Create minimal user profile from auth registration event
  async createUserFromRegistration(registrationData) {
    if (!this.pool) {
      console.error('Database pool not available, cannot create user profile');
      return;
    }

    try {
      // Extract data from the auth service registration event
      const { userId, email, created_at, name, surname, phone } = registrationData;
      
      // Validate required data is present
      if (!userId || !email) {
        console.error('Missing required user data from auth service:', { userId, email });
        return;
      }
      
      // Check if user already exists (avoid duplicates)
      const existingUser = await this.pool.query('SELECT 1 FROM users WHERE id = $1', [userId]);
      if (existingUser.rowCount > 0) {
        console.log(`User ${userId} already exists, skipping creation`);
        return;
      }

      // Create user profile using provided registration fields via Kafka
      const result = await this.pool.query(
        'INSERT INTO users (id, name, surname, email, phone, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
        [
          userId,
          typeof name === 'string' ? name : '',
          typeof surname === 'string' ? surname : '',
          email,
          typeof phone === 'string' ? phone : '',
          created_at || new Date()
        ]
      );

      const newUser = result.rows[0];
      console.log(`User profile created successfully for user: ${userId}`);

      // Publish user created event to notify other services
      await this.publishUserCreated(newUser);

    } catch (error) {
      console.error('Failed to create user from registration event:', error);
      
      // If there's a unique constraint violation, it means the user already exists
      if (error.code === '23505') {
        console.log(`User ${registrationData.userId} already exists (duplicate key), skipping creation`);
      }
    }
  }

  // User lifecycle events
  async publishUserCreated(userData) {
    try {
      const event = {
        eventType: 'USER_CREATED',
        userId: userData.id,
        data: {
          userId: userData.id,
          name: userData.name,
          surname: userData.surname,
          email: userData.email,
          phone: userData.phone,
          createdAt: userData.created_at
        },
        timestamp: new Date().toISOString()
      };

      await this.producer.send({
        topic: 'sepetix.user.events',
        messages: [{ value: JSON.stringify(event) }]
      });
      console.log('User created event published:', userData.id);
    } catch (error) {
      console.error('Failed to publish user created event:', error);
    }
  }

  async publishUserUpdated(userId, previousData, newData, updatedFields) {
    try {
      const event = createEvent(EventTypes.USER_UPDATED, userId, {
        userId,
        previousData,
        newData,
        updatedFields,
        updatedAt: newData.updated_at
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User updated event published:', userId);
    } catch (error) {
      console.error('Failed to publish user updated event:', error);
    }
  }

  async publishUserDeleted(userId, userData) {
    try {
      const event = createEvent(EventTypes.USER_DELETED, userId, {
        userId,
        name: userData.name,
        surname: userData.surname,
        email: userData.email,
        deletedAt: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User deleted event published:', userId);
    } catch (error) {
      console.error('Failed to publish user deleted event:', error);
    }
  }

  async publishUserViewed(userId, userProfile) {
    try {
      const event = createEvent(EventTypes.USER_PROFILE_VIEWED, userId, {
        userId,
        name: userProfile.name,
        surname: userProfile.surname,
        email: userProfile.email,
        viewedAt: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User profile viewed event published:', userId);
    } catch (error) {
      console.error('Failed to publish user profile viewed event:', error);
    }
  }

  // Address management events
  async publishAddressCreated(userId, addressData) {
    try {
      const event = createEvent(EventTypes.USER_ADDRESS_CREATED, userId, {
        userId,
        addressId: addressData.id,
        address: addressData.address,
        createdAt: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User address created event published:', userId);
    } catch (error) {
      console.error('Failed to publish address created event:', error);
    }
  }

  async publishAddressUpdated(userId, addressId, previousAddress, newAddress) {
    try {
      const event = createEvent(EventTypes.USER_ADDRESS_UPDATED, userId, {
        userId,
        addressId,
        previousAddress,
        newAddress,
        updatedAt: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User address updated event published:', userId);
    } catch (error) {
      console.error('Failed to publish address updated event:', error);
    }
  }

  async publishAddressDeleted(userId, addressId, addressData) {
    try {
      const event = createEvent(EventTypes.USER_ADDRESS_DELETED, userId, {
        userId,
        addressId,
        address: addressData.address,
        deletedAt: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User address deleted event published:', userId);
    } catch (error) {
      console.error('Failed to publish address deleted event:', error);
    }
  }

  async publishAddressesViewed(userId, addresses) {
    try {
      const event = createEvent(EventTypes.USER_ADDRESSES_VIEWED, userId, {
        userId,
        totalAddresses: addresses.length,
        viewedAt: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User addresses viewed event published:', userId);
    } catch (error) {
      console.error('Failed to publish addresses viewed event:', error);
    }
  }

  // User conversion to store
  async publishUserConvertedToStore(userId, storeData) {
    try {
      const event = createEvent(EventTypes.USER_CONVERTED_TO_STORE, userId, {
        userId,
        storeId: storeData.id,
        storeName: storeData.name,
        storeEmail: storeData.email,
        storePhone: storeData.phone,
        convertedAt: new Date().toISOString(),
        originalUserData: {
          name: storeData.name,
          surname: storeData.surname,
          email: storeData.email
        }
      });

      await this.producer.send({
        topic: Topics.USER_EVENTS,
        messages: [
          {
            key: userId,
            value: JSON.stringify(event)
          }
        ]
      });
      
      console.log('User converted to store event published:', userId, '->', storeData.id);
    } catch (error) {
      console.error('Failed to publish user converted to store event:', error);
    }
  }

  // User analytics and metrics
  async publishUserMetrics(userId, metrics) {
    try {
      const event = createEvent('user.metrics', userId, {
        userId,
        totalOrders: metrics.totalOrders || 0,
        totalSpent: metrics.totalSpent || 0,
        averageOrderValue: metrics.averageOrderValue || 0,
        totalReviews: metrics.totalReviews || 0,
        averageRating: metrics.averageRating || 0,
        accountAge: metrics.accountAge || 0,
        lastOrderDate: metrics.lastOrderDate,
        lastLoginDate: metrics.lastLoginDate,
        preferredCategories: metrics.preferredCategories || [],
        loyaltyScore: metrics.loyaltyScore || 0,
        calculatedAt: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User metrics event published:', userId);
    } catch (error) {
      console.error('Failed to publish user metrics event:', error);
    }
  }

  async publishUserBehaviorAnalytics(userId, behaviorData) {
    try {
      const event = createEvent('user.behavior.analytics', userId, {
        userId,
        sessionDuration: behaviorData.sessionDuration,
        pagesVisited: behaviorData.pagesVisited || [],
        itemsViewed: behaviorData.itemsViewed || [],
        searchQueries: behaviorData.searchQueries || [],
        cartActions: behaviorData.cartActions || [],
        purchaseIntent: behaviorData.purchaseIntent || 'low',
        deviceType: behaviorData.deviceType,
        location: behaviorData.location,
        timestamp: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User behavior analytics event published:', userId);
    } catch (error) {
      console.error('Failed to publish user behavior analytics event:', error);
    }
  }

  // Cross-service event handlers for user analytics
  async handleOrderEvent(event) {
    try {
      if (event.eventType === 'ORDER_CREATED' || event.eventType === 'ORDER_COMPLETED') {
        // Update user purchase history and metrics
        console.log(`Processing order event for user analytics: ${event.eventType}`);
        
        // Could trigger user loyalty score recalculation
        if (event.data.customerId) {
          await this.publishUserActivityEvent(event.data.customerId, 'order_activity', {
            orderId: event.data.orderId,
            orderValue: event.data.totalAmount,
            orderStatus: event.data.status,
            activityType: event.eventType
          });
        }
      }
    } catch (error) {
      console.error('Error handling order event in user service:', error);
    }
  }

  async handleReviewEvent(event) {
    try {
      if (event.eventType === 'REVIEW_CREATED') {
        console.log(`Processing review event for user analytics: ${event.eventType}`);
        
        // Update user engagement metrics
        if (event.data.customerId) {
          await this.publishUserActivityEvent(event.data.customerId, 'review_activity', {
            reviewId: event.data.reviewId,
            itemId: event.data.itemId,
            rating: event.data.rating,
            activityType: event.eventType
          });
        }
      }
    } catch (error) {
      console.error('Error handling review event in user service:', error);
    }
  }

  async handleCartEvent(event) {
    try {
      if (event.eventType === 'CART_ITEM_ADDED' || event.eventType === 'CART_UPDATED') {
        console.log(`Processing cart event for user analytics: ${event.eventType}`);
        
        // Track user shopping behavior
        if (event.data.customerId) {
          await this.publishUserActivityEvent(event.data.customerId, 'shopping_activity', {
            cartId: event.data.cartId,
            itemId: event.data.itemId,
            quantity: event.data.quantity,
            activityType: event.eventType
          });
        }
      }
    } catch (error) {
      console.error('Error handling cart event in user service:', error);
    }
  }

  async handleAuthEvent(event) {
    try {
      if (event.eventType === 'USER_LOGGED_IN' || event.eventType === 'USER_LOGGED_OUT') {
        console.log(`Processing auth event for user analytics: ${event.eventType}`);
        
        // Track user session data
        if (event.data.userId) {
          await this.publishUserActivityEvent(event.data.userId, 'auth_activity', {
            sessionId: event.data.sessionId,
            loginMethod: event.data.loginMethod,
            deviceInfo: event.data.deviceInfo,
            activityType: event.eventType
          });
        }
      }
    } catch (error) {
      console.error('Error handling auth event in user service:', error);
    }
  }

  async publishUserActivityEvent(userId, activityType, activityData) {
    try {
      const event = createEvent('user.activity', userId, {
        userId,
        activityType,
        activityData,
        timestamp: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log(`User activity event published: ${activityType} for user ${userId}`);
    } catch (error) {
      console.error('Failed to publish user activity event:', error);
    }
  }

  // User segmentation and recommendations
  async publishUserSegmentationUpdate(userId, segments) {
    try {
      const event = createEvent('user.segmentation.updated', userId, {
        userId,
        segments,
        updatedAt: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User segmentation updated event published:', userId);
    } catch (error) {
      console.error('Failed to publish user segmentation event:', error);
    }
  }

  async publishUserRecommendationGenerated(userId, recommendations) {
    try {
      const event = createEvent('user.recommendation.generated', userId, {
        userId,
        recommendationType: recommendations.type,
        recommendations: recommendations.items,
        confidence: recommendations.confidence,
        generatedAt: new Date().toISOString()
      });

      await this.kafkaClient.produce(Topics.USER_EVENTS, event);
      console.log('User recommendation generated event published:', userId);
    } catch (error) {
      console.error('Failed to publish user recommendation event:', error);
    }
  }

  async disconnect() {
    try {
      if (this.consumer) {
        await this.consumer.disconnect();
      }
      if (this.producer) {
        await this.producer.disconnect();
      }
      console.log('User Kafka service disconnected');
    } catch (error) {
      console.error('Error disconnecting User Kafka service:', error);
    }
  }
}

module.exports = UserKafkaService;

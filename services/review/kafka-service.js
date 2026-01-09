const { Kafka } = require('kafkajs');

const Topics = {
  REVIEW_EVENTS: 'sepetix.review.events',
  ITEM_EVENTS: 'sepetix.item.events',
  REVIEW_REQUESTS: 'sepetix.review.requests',
  REVIEW_RESPONSES: 'sepetix.review.responses',
  USER_EVENTS: 'sepetix.user.events',
  USER_REQUESTS: 'sepetix.user.requests',
  USER_RESPONSES: 'sepetix.user.responses',
  ORDER_EVENTS: 'sepetix.order.events'
};

class ReviewKafkaService {
  constructor() {
    this.kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID || 'review-service',
            brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    this.producer = this.kafka.producer();
    this.consumer = this.kafka.consumer({ groupId: 'review-service-group' });
    this.isInitialized = false;
    this.pendingUserRequests = new Map();
  }

  async initialize() {
    try {
      await this.producer.connect();
      await this.consumer.connect();

      await this.consumer.subscribe({ topic: Topics.ITEM_EVENTS, fromBeginning: false });
      await this.consumer.subscribe({ topic: Topics.USER_EVENTS, fromBeginning: false });
      await this.consumer.subscribe({ topic: Topics.ORDER_EVENTS, fromBeginning: false });
      await this.consumer.subscribe({ topic: Topics.REVIEW_REQUESTS, fromBeginning: false });
      await this.consumer.subscribe({ topic: Topics.USER_RESPONSES, fromBeginning: false });

      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const event = JSON.parse(message.value.toString());
            if (topic === Topics.REVIEW_REQUESTS && (event.eventType || '').toLowerCase() === 'review.item.summary.requested') {
              await this.handleItemSummaryRequest(event.data || {});
              return;
            }
            if (topic === Topics.USER_RESPONSES && (event.eventType || '').toLowerCase() === 'user.profile.response') {
              this.handleUserProfilesResponse(event.data || {});
              return;
            }
            // Handle other events as needed (optional)
          } catch (error) {
            console.error('Review Kafka service failed to process message:', error);
          }
        }
      });

      this.isInitialized = true;
      console.log('Review Kafka service initialized successfully');
    } catch (error) {
      console.error('Failed to initialize Review Kafka service:', error);
      throw error;
    }
  }

  async handleItemSummaryRequest(data) {
    const { itemId, requestId } = data;
    if (!itemId || !requestId) return;
    try {
      const { pool } = require('./app');
      const result = await pool.query(
        'SELECT COUNT(*)::int AS total, COALESCE(AVG(rating), 0)::numeric(3,2) AS avg FROM reviews WHERE item_id = $1',
        [itemId]
      );
      const row = result.rows[0] || { total: 0, avg: 0 };
      const response = {
        eventType: 'review.item.summary.response',
        data: {
          requestId,
          itemId,
          totalReviews: Number(row.total) || 0,
          averageRating: parseFloat(row.avg) || 0
        }
      };
      await this.producer.send({
        topic: Topics.REVIEW_RESPONSES,
        messages: [{ key: requestId, value: JSON.stringify(response) }]
      });
    } catch (error) {
      console.error('Failed to handle item summary request:', error);
    }
  }

  async requestUserProfiles(userIds, timeoutMs = 1200) {
    if (!Array.isArray(userIds) || userIds.length === 0) return [];
    const requestId = `usr-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const result = new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingUserRequests.delete(requestId);
        resolve([]);
      }, timeoutMs);
      this.pendingUserRequests.set(requestId, (users) => {
        clearTimeout(timer);
        this.pendingUserRequests.delete(requestId);
        resolve(users);
      });
    });

    const event = { eventType: 'user.profile.requested', data: { requestId, userIds } };
    await this.producer.send({
      topic: Topics.USER_REQUESTS,
      messages: [{ key: requestId, value: JSON.stringify(event) }]
    });
    return result;
  }

  handleUserProfilesResponse(data) {
    const { requestId, users } = data || {};
    const cb = requestId && this.pendingUserRequests.get(requestId);
    if (cb) cb(users || []);
  }

  // Helper to create a consistent event envelope
  createEvent(eventType, data = {}) {
    return {
      eventType,
      data: {
        ...data,
        emittedAt: new Date().toISOString()
      }
    };
  }

  async publishReviewCreated(reviewId, payload) {
    if (!this.isInitialized) return;
    const event = this.createEvent('review.created', { reviewId, ...payload });
    await this.producer.send({
      topic: Topics.REVIEW_EVENTS,
      messages: [{ key: reviewId, value: JSON.stringify(event) }]
    });
  }

  async publishReviewDeleted(reviewId, payload) {
    if (!this.isInitialized) return;
    const event = this.createEvent('review.deleted', { reviewId, ...payload });
    await this.producer.send({
      topic: Topics.REVIEW_EVENTS,
      messages: [{ key: reviewId, value: JSON.stringify(event) }]
    });
  }

  async publishReviewMetrics(reviewId, metrics) {
    if (!this.isInitialized) return;
    const event = this.createEvent('review.metrics', { reviewId, ...metrics });
    await this.producer.send({
      topic: Topics.REVIEW_EVENTS,
      messages: [{ key: reviewId, value: JSON.stringify(event) }]
    });
  }

  async publishNewReviewNotification(data) {
    if (!this.isInitialized) return;
    const event = this.createEvent('review.notification.new', data);
    const key = data?.reviewId || data?.itemId || `${Date.now()}`;
    await this.producer.send({
      topic: Topics.REVIEW_EVENTS,
      messages: [{ key, value: JSON.stringify(event) }]
    });
  }

  async publishItemRatingUpdated(itemId, summary) {
    if (!this.isInitialized) return;
    const event = this.createEvent('review.item.rating.updated', { itemId, ...summary });
    await this.producer.send({
      topic: Topics.REVIEW_EVENTS,
      messages: [{ key: itemId, value: JSON.stringify(event) }]
    });
  }

  async disconnect() {
    try {
      await this.producer.disconnect();
      await this.consumer.disconnect();
    } catch (error) {
      console.error('Error disconnecting Review Kafka service:', error);
    }
  }
}

module.exports = ReviewKafkaService;

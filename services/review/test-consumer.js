const { KafkaClient, Topics } = require('../../shared/kafka');

class ReviewTestConsumer {
  constructor() {
    this.kafkaClient = new KafkaClient({
      clientId: 'review-test-consumer',
      brokers: [process.env.KAFKA_BROKER || 'localhost:9092'],
      groupId: 'review-test-group'
    });
  }

  async initialize() {
    try {
      await this.kafkaClient.connect();
      console.log('Review test consumer connected to Kafka');
      
      // Subscribe to review events topic
      await this.kafkaClient.subscribe(Topics.REVIEW_EVENTS, this.handleReviewEvent.bind(this));
      
      // Subscribe to item events topic (for rating updates)
      await this.kafkaClient.subscribe(Topics.ITEM_EVENTS, this.handleItemEvent.bind(this));
      
      console.log(`Subscribed to topics: ${Topics.REVIEW_EVENTS}, ${Topics.ITEM_EVENTS}`);
      console.log('Listening for review events...\n');
      
    } catch (error) {
      console.error('Failed to initialize review test consumer:', error);
      throw error;
    }
  }

  async handleReviewEvent(event) {
    console.log('\n=== REVIEW EVENT ===');
    console.log('Topic:', Topics.REVIEW_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Review ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    
    // Format specific event data based on type
    if (event.eventType === 'review.created') {
      console.log('Review Details:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Rating: ${event.data.rating}/5`);
      console.log(`  - Comment: "${event.data.comment}"`);
    } else if (event.eventType === 'review.deleted') {
      console.log('Deleted Review:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Rating: ${event.data.rating}/5`);
    } else if (event.eventType === 'review.metrics') {
      console.log('Review Metrics:');
      console.log(`  - Comment Length: ${event.data.commentLength} chars`);
      console.log(`  - Rating: ${event.data.rating}/5`);
      console.log(`  - Source: ${event.data.reviewSource}`);
    } else if (event.eventType === 'review.notification.created') {
      console.log('Review Notification:');
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Rating: ${event.data.rating}/5`);
    }
    
    console.log('Raw Data:', JSON.stringify(event.data, null, 2));
    console.log('===================\n');
  }

  async handleItemEvent(event) {
    // Only show item rating updates from reviews
    if (event.eventType === 'item.rating.updated') {
      console.log('\n=== ITEM RATING UPDATE ===');
      console.log('Topic:', Topics.ITEM_EVENTS);
      console.log('Event Type:', event.eventType);
      console.log('Item ID:', event.entityId);
      console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
      console.log('Rating Summary:');
      console.log(`  - Average Rating: ${event.data.averageRating}/5`);
      console.log(`  - Total Reviews: ${event.data.totalReviews}`);
      console.log('  - Rating Distribution:', event.data.ratingDistribution);
      console.log('=========================\n');
    }
  }

  async disconnect() {
    if (this.kafkaClient) {
      await this.kafkaClient.disconnect();
    }
  }
}

// Initialize and start the test consumer
const testConsumer = new ReviewTestConsumer();

const gracefulShutdown = async (signal) => {
  console.log(`\nReceived ${signal}, shutting down consumer...`);
  try {
    await testConsumer.disconnect();
    console.log('Test consumer shut down gracefully');
    process.exit(0);
  } catch (error) {
    console.error('Error during shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start the consumer
testConsumer.initialize().catch(error => {
  console.error('Failed to start test consumer:', error);
  process.exit(1);
});

console.log('Review Test Consumer started');
console.log('Topics being monitored:');
console.log(`- ${Topics.REVIEW_EVENTS} (review lifecycle and analytics events)`);
console.log(`- ${Topics.ITEM_EVENTS} (item rating aggregation events)`);
console.log('\nPress Ctrl+C to stop the consumer\n');

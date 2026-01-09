const { KafkaClient, Topics } = require('../../shared/kafka');

class StoreTestConsumer {
  constructor() {
    this.kafkaClient = new KafkaClient({
      clientId: 'store-test-consumer',
      brokers: [process.env.KAFKA_BROKER || 'localhost:9092'],
      groupId: 'store-test-group'
    });
  }

  async initialize() {
    try {
      await this.kafkaClient.connect();
      console.log('Store test consumer connected to Kafka');
      
      // Subscribe to store events topic
      await this.kafkaClient.subscribe(Topics.STORE_EVENTS, this.handleStoreEvent.bind(this));
      
      console.log(`Subscribed to topics: ${Topics.STORE_EVENTS}`);
      console.log('Listening for store events...\n');
      
    } catch (error) {
      console.error('Failed to initialize store test consumer:', error);
      throw error;
    }
  }

  async handleStoreEvent(event) {
    console.log('\n=== STORE EVENT ===');
    console.log('Topic:', Topics.STORE_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Store ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    
    // Format specific event data based on type
    if (event.eventType === 'store.created') {
      console.log('New Store Created:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Store Name: "${event.data.name}"`);
      console.log(`  - Image URL: ${event.data.imageUrl}`);
      console.log(`  - Created At: ${new Date(event.data.createdAt).toLocaleString()}`);
    } else if (event.eventType === 'store.updated') {
      console.log('Store Updated:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Updated Fields: ${event.data.updatedFields?.join(', ')}`);
      console.log('  - Previous Data:', event.data.previousData);
      console.log('  - New Data:', event.data.newData);
      console.log(`  - Updated At: ${new Date(event.data.updatedAt).toLocaleString()}`);
    } else if (event.eventType === 'store.deleted') {
      console.log('Store Deleted:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Store Name: "${event.data.name}"`);
      console.log(`  - Deleted At: ${new Date(event.data.deletedAt).toLocaleString()}`);
    } else if (event.eventType === 'store.listing.viewed') {
      console.log('Store Listing Viewed:');
      console.log(`  - Total Stores: ${event.data.totalStores}`);
      console.log(`  - Page Requested: ${event.data.requestedPage}`);
      console.log(`  - Limit: ${event.data.requestedLimit}`);
      console.log(`  - Results Returned: ${event.data.returnedCount}`);
    } else if (event.eventType === 'store.details.viewed') {
      console.log('Store Details Viewed:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Store Name: "${event.data.storeName}"`);
      console.log(`  - Viewed At: ${new Date(event.data.viewedAt).toLocaleString()}`);
    } else if (event.eventType === 'store.metrics') {
      console.log('Store Metrics:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Total Orders: ${event.data.totalOrders}`);
      console.log(`  - Total Revenue: $${event.data.totalRevenue}`);
      console.log(`  - Average Order Value: $${event.data.averageOrderValue}`);
      console.log(`  - Total Items: ${event.data.totalItems}`);
      console.log(`  - Average Rating: ${event.data.averageRating}/5`);
      console.log(`  - Completion Rate: ${event.data.completionRate}%`);
      console.log(`  - Cancellation Rate: ${event.data.cancellationRate}%`);
    } else if (event.eventType === 'store.performance') {
      console.log('Store Performance Analytics:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Period: ${event.data.period}`);
      console.log(`  - Order Count: ${event.data.orderCount}`);
      console.log(`  - Revenue: $${event.data.revenue}`);
      console.log(`  - New Customers: ${event.data.newCustomers}`);
      console.log(`  - Repeat Customers: ${event.data.repeatCustomers}`);
    } else if (event.eventType === 'store.rating.updated') {
      console.log('Store Rating Updated:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Average Rating: ${event.data.averageRating}/5`);
      console.log(`  - Total Reviews: ${event.data.totalReviews}`);
      console.log(`  - Previous Rating: ${event.data.previousRating}/5`);
    } else if (event.eventType === 'store.status.changed') {
      console.log('Store Status Changed:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Previous Status: ${event.data.previousStatus}`);
      console.log(`  - New Status: ${event.data.newStatus}`);
      console.log(`  - Reason: ${event.data.reason}`);
      console.log(`  - Changed By: ${event.data.changedBy}`);
    } else if (event.eventType === 'store.inventory.alert') {
      console.log('Store Inventory Alert:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Alert Type: ${event.data.alertType}`);
      console.log(`  - Alert Level: ${event.data.alertLevel}`);
      console.log(`  - Total Affected Items: ${event.data.totalAffected}`);
    } else if (event.eventType === 'store.owner.alert') {
      console.log('Store Owner Alert:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Alert Type: ${event.data.alertType}`);
      console.log(`  - Priority: ${event.data.priority}`);
      console.log(`  - Message: ${event.data.message}`);
      console.log(`  - Action Required: ${event.data.actionRequired}`);
    } else if (event.eventType === 'store.recommendation.generated') {
      console.log('Store Recommendation Generated:');
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Type: ${event.data.recommendationType}`);
      console.log(`  - Confidence: ${event.data.confidence}`);
      console.log(`  - Recommendations: ${event.data.recommendations?.length || 0} items`);
    }
    
    console.log('Raw Data:', JSON.stringify(event.data, null, 2));
    console.log('==================\n');
  }

  async disconnect() {
    if (this.kafkaClient) {
      await this.kafkaClient.disconnect();
    }
  }
}

// Initialize and start the test consumer
const testConsumer = new StoreTestConsumer();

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

console.log('Store Test Consumer started');
console.log('Topics being monitored:');
console.log(`- ${Topics.STORE_EVENTS} (store management and analytics events)`);
console.log('\nEvent Types to Watch:');
console.log('- store.created (new store registration)');
console.log('- store.updated (store information changes)');
console.log('- store.deleted (store removal)');
console.log('- store.listing.viewed (store directory analytics)');
console.log('- store.details.viewed (individual store views)');
console.log('- store.metrics (performance metrics)');
console.log('- store.performance (business analytics)');
console.log('- store.rating.updated (rating aggregation)');
console.log('- store.status.changed (operational status)');
console.log('- store.inventory.alert (stock alerts)');
console.log('- store.owner.alert (owner notifications)');
console.log('- store.recommendation.generated (AI recommendations)');
console.log('\nPress Ctrl+C to stop the consumer\n');

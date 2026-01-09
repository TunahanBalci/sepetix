const { KafkaClient, Topics } = require('../../shared/kafka');

class UserTestConsumer {
  constructor() {
    this.kafkaClient = new KafkaClient({
      clientId: 'user-test-consumer',
      brokers: [process.env.KAFKA_BROKER || 'localhost:9092'],
      groupId: 'user-test-group'
    });
  }

  async initialize() {
    try {
      await this.kafkaClient.connect();
      console.log('User test consumer connected to Kafka');
      
      // Subscribe to user events topic
      await this.kafkaClient.subscribe(Topics.USER_EVENTS, this.handleUserEvent.bind(this));
      
      console.log(`Subscribed to topics: ${Topics.USER_EVENTS}`);
      console.log('Listening for user events...\n');
      
    } catch (error) {
      console.error('Failed to initialize user test consumer:', error);
      throw error;
    }
  }

  async handleUserEvent(event) {
    console.log('\n=== USER EVENT ===');
    console.log('Topic:', Topics.USER_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('User ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    
    // Format specific event data based on type
    if (event.eventType === 'user.created') {
      console.log('New User Created:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Name: ${event.data.name} ${event.data.surname}`);
      console.log(`  - Email: ${event.data.email}`);
      console.log(`  - Phone: ${event.data.phone}`);
      console.log(`  - Image URL: ${event.data.imageUrl}`);
      console.log(`  - Created At: ${new Date(event.data.createdAt).toLocaleString()}`);
    } else if (event.eventType === 'user.updated') {
      console.log('User Updated:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Updated Fields: ${event.data.updatedFields?.join(', ')}`);
      console.log('  - Previous Data:', JSON.stringify(event.data.previousData, null, 4));
      console.log('  - New Data:', JSON.stringify(event.data.newData, null, 4));
      console.log(`  - Updated At: ${new Date(event.data.updatedAt).toLocaleString()}`);
    } else if (event.eventType === 'user.deleted') {
      console.log('User Deleted:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Name: ${event.data.name} ${event.data.surname}`);
      console.log(`  - Email: ${event.data.email}`);
      console.log(`  - Deleted At: ${new Date(event.data.deletedAt).toLocaleString()}`);
    } else if (event.eventType === 'user.profile.viewed') {
      console.log('User Profile Viewed:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Name: ${event.data.name} ${event.data.surname}`);
      console.log(`  - Email: ${event.data.email}`);
      console.log(`  - Viewed At: ${new Date(event.data.viewedAt).toLocaleString()}`);
    } else if (event.eventType === 'user.address.created') {
      console.log('User Address Created:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Address ID: ${event.data.addressId}`);
      console.log(`  - Address: "${event.data.address}"`);
      console.log(`  - Created At: ${new Date(event.data.createdAt).toLocaleString()}`);
    } else if (event.eventType === 'user.address.updated') {
      console.log('User Address Updated:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Address ID: ${event.data.addressId}`);
      console.log(`  - Previous Address: "${event.data.previousAddress}"`);
      console.log(`  - New Address: "${event.data.newAddress}"`);
      console.log(`  - Updated At: ${new Date(event.data.updatedAt).toLocaleString()}`);
    } else if (event.eventType === 'user.address.deleted') {
      console.log('User Address Deleted:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Address ID: ${event.data.addressId}`);
      console.log(`  - Address: "${event.data.address}"`);
      console.log(`  - Deleted At: ${new Date(event.data.deletedAt).toLocaleString()}`);
    } else if (event.eventType === 'user.addresses.viewed') {
      console.log('User Addresses Viewed:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Total Addresses: ${event.data.totalAddresses}`);
      console.log(`  - Viewed At: ${new Date(event.data.viewedAt).toLocaleString()}`);
    } else if (event.eventType === 'user.metrics') {
      console.log('User Metrics:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Total Orders: ${event.data.totalOrders}`);
      console.log(`  - Total Spent: $${event.data.totalSpent}`);
      console.log(`  - Average Order Value: $${event.data.averageOrderValue}`);
      console.log(`  - Total Reviews: ${event.data.totalReviews}`);
      console.log(`  - Average Rating: ${event.data.averageRating}/5`);
      console.log(`  - Account Age: ${event.data.accountAge} days`);
      console.log(`  - Last Order: ${event.data.lastOrderDate ? new Date(event.data.lastOrderDate).toLocaleString() : 'Never'}`);
      console.log(`  - Last Login: ${event.data.lastLoginDate ? new Date(event.data.lastLoginDate).toLocaleString() : 'Never'}`);
      console.log(`  - Preferred Categories: ${event.data.preferredCategories?.join(', ') || 'None'}`);
      console.log(`  - Loyalty Score: ${event.data.loyaltyScore}`);
      console.log(`  - Calculated At: ${new Date(event.data.calculatedAt).toLocaleString()}`);
    } else if (event.eventType === 'user.behavior.analytics') {
      console.log('User Behavior Analytics:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Session Duration: ${event.data.sessionDuration} minutes`);
      console.log(`  - Pages Visited: ${event.data.pagesVisited?.length || 0} pages`);
      console.log(`  - Items Viewed: ${event.data.itemsViewed?.length || 0} items`);
      console.log(`  - Search Queries: ${event.data.searchQueries?.length || 0} queries`);
      console.log(`  - Cart Actions: ${event.data.cartActions?.length || 0} actions`);
      console.log(`  - Purchase Intent: ${event.data.purchaseIntent}`);
      console.log(`  - Device Type: ${event.data.deviceType}`);
      console.log(`  - Location: ${event.data.location}`);
    } else if (event.eventType === 'user.activity') {
      console.log('User Activity:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Activity Type: ${event.data.activityType}`);
      console.log(`  - Activity Data:`, JSON.stringify(event.data.activityData, null, 4));
    } else if (event.eventType === 'user.segmentation.updated') {
      console.log('User Segmentation Updated:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Segments: ${event.data.segments?.join(', ')}`);
      console.log(`  - Updated At: ${new Date(event.data.updatedAt).toLocaleString()}`);
    } else if (event.eventType === 'user.recommendation.generated') {
      console.log('User Recommendation Generated:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Type: ${event.data.recommendationType}`);
      console.log(`  - Recommendations: ${event.data.recommendations?.length || 0} items`);
      console.log(`  - Confidence: ${event.data.confidence}`);
      console.log(`  - Generated At: ${new Date(event.data.generatedAt).toLocaleString()}`);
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
const testConsumer = new UserTestConsumer();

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

console.log('User Test Consumer started');
console.log('Topics being monitored:');
console.log(`- ${Topics.USER_EVENTS} (user management and analytics events)`);
console.log('\nEvent Types to Watch:');
console.log('- user.created (new user registration)');
console.log('- user.updated (profile changes)');
console.log('- user.deleted (account deletion)');
console.log('- user.profile.viewed (profile access)');
console.log('- user.address.created (new address added)');
console.log('- user.address.updated (address changes)');
console.log('- user.address.deleted (address removal)');
console.log('- user.addresses.viewed (address list access)');
console.log('- user.metrics (user analytics and statistics)');
console.log('- user.behavior.analytics (behavioral analysis)');
console.log('- user.activity (cross-service activity tracking)');
console.log('- user.segmentation.updated (user categorization)');
console.log('- user.recommendation.generated (personalized recommendations)');
console.log('\nPress Ctrl+C to stop the consumer\n');

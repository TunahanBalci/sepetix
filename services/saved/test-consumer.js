const { Kafka } = require('kafkajs');

const Topics = {
  SAVED_EVENTS: 'sepetix.saved.events',
  CART_EVENTS: 'sepetix.cart.events',
  ITEM_EVENTS: 'sepetix.item.events',
  USER_EVENTS: 'sepetix.user.events'
};

class SavedTestConsumer {
  constructor() {
    this.kafka = new Kafka({
      clientId: 'saved-test-consumer',
            brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    this.consumer = this.kafka.consumer({ groupId: 'saved-test-group' });
  }
  async initialize() {
    try {
      await this.consumer.connect();
      console.log('Saved test consumer connected to Kafka');
      
      // Subscribe to saved events topic
      await this.consumer.subscribe({ topic: Topics.SAVED_EVENTS, fromBeginning: false });
      
      // Start consuming messages
      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const event = JSON.parse(message.value.toString());
            await this.handleSavedEvent(event);
          } catch (error) {
            console.error('Error processing saved event:', error);
          }
        },
      });
      
      console.log(`Subscribed to topics: ${Topics.SAVED_EVENTS}`);
      console.log('Listening for saved events...\n');
      
    } catch (error) {
      console.error('Failed to initialize saved test consumer:', error);
      throw error;
    }
  }

  async handleSavedEvent(event) {
    console.log('\n=== SAVED EVENT ===');
    console.log('Topic:', Topics.SAVED_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Entity ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    
    // Format specific event data based on type
    if (event.eventType === 'saved.list.created') {
      console.log('New Saved List:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Saved List ID: ${event.data.savedId}`);
    } else if (event.eventType === 'saved.item.added') {
      console.log('Item Added to Saved List:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Source: ${event.data.source}`);
    } else if (event.eventType === 'saved.item.removed') {
      console.log('Item Removed from Saved List:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Reason: ${event.data.reason}`);
    } else if (event.eventType === 'saved.item.moved.to.cart') {
      console.log('Item Moved to Cart (Conversion):');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Conversion Time: ${(event.data.conversionTime / 1000 / 60).toFixed(1)} minutes`);
    } else if (event.eventType === 'saved.metrics') {
      console.log('Saved List Metrics:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Total Saved Items: ${event.data.totalSavedItems}`);
      console.log(`  - Unique Items: ${event.data.uniqueItems}`);
      console.log(`  - Average Save Duration: ${(event.data.averageSaveDuration / 3600).toFixed(1)} hours`);
    } else if (event.eventType === 'saved.behavior') {
      console.log('User Behavior Analytics:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Action: ${event.data.actionType}`);
      console.log(`  - Item ID: ${event.data.itemId || 'N/A'}`);
      console.log(`  - Time of Day: ${event.data.timeOfDay}:00`);
      console.log(`  - Device: ${event.data.deviceType}`);
    } else if (event.eventType === 'saved.price.drop.alert') {
      console.log('Price Drop Alert:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Old Price: $${event.data.oldPrice}`);
      console.log(`  - New Price: $${event.data.newPrice}`);
      console.log(`  - Discount: ${event.data.discountPercentage}%`);
    } else if (event.eventType === 'saved.back.in.stock.alert') {
      console.log('Back in Stock Alert:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Stock Level: ${event.data.stockLevel}`);
    } else if (event.eventType === 'saved.list.reminder') {
      console.log('Saved List Reminder:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Reminder Type: ${event.data.reminderType}`);
      console.log(`  - Item Count: ${event.data.itemCount}`);
    } else if (event.eventType === 'saved.recommendation.generated') {
      console.log('Saved Recommendations:');
      console.log(`  - User ID: ${event.data.userId}`);
      console.log(`  - Type: ${event.data.recommendationType}`);
      console.log(`  - Confidence: ${event.data.confidence}`);
      console.log(`  - Recommended Items: ${event.data.recommendedItems?.length || 0}`);
    }
    
    console.log('Raw Data:', JSON.stringify(event.data, null, 2));
    console.log('==================\n');
  }

  async disconnect() {
    if (this.consumer) {
      await this.consumer.disconnect();
    }
  }
}

// Initialize and start the test consumer
const testConsumer = new SavedTestConsumer();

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

console.log('Saved Test Consumer started');
console.log('Topics being monitored:');
console.log(`- ${Topics.SAVED_EVENTS} (saved list management and analytics events)`);
console.log('\nEvent Types to Watch:');
console.log('- saved.list.created (new wishlist creation)');
console.log('- saved.item.added (item bookmarked)');
console.log('- saved.item.removed (item unbookmarked)');
console.log('- saved.item.moved.to.cart (conversion tracking)');
console.log('- saved.metrics (user engagement analytics)');
console.log('- saved.behavior (behavioral analytics)');
console.log('- saved.price.drop.alert (price notifications)');
console.log('- saved.back.in.stock.alert (stock notifications)');
console.log('- saved.list.reminder (engagement reminders)');
console.log('- saved.recommendation.generated (personalized recommendations)');
console.log('\nPress Ctrl+C to stop the consumer\n');

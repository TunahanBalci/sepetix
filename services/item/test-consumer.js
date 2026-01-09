const { KafkaClient, Topics } = require('../../shared/kafka');

class ItemTestConsumer {
  constructor() {
    this.kafkaClient = new KafkaClient({
      clientId: 'item-test-consumer',
      brokers: [process.env.KAFKA_BROKER || 'localhost:9092'],
      groupId: 'item-test-group'
    });
  }

  async initialize() {
    try {
      await this.kafkaClient.connect();
      console.log('Item test consumer connected to Kafka');
      
      // Subscribe to item events topic
      await this.kafkaClient.subscribe(Topics.ITEM_EVENTS, this.handleItemEvent.bind(this));
      
      console.log(`Subscribed to topics: ${Topics.ITEM_EVENTS}`);
      console.log('Listening for item events...\n');
      
    } catch (error) {
      console.error('Failed to initialize item test consumer:', error);
      throw error;
    }
  }

  async handleItemEvent(event) {
    console.log('\n=== ITEM EVENT ===');
    console.log('Topic:', Topics.ITEM_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Item ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    
    // Format specific event data based on type
    if (event.eventType === 'item.created') {
      console.log('New Item Created:');
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Name: "${event.data.name}"`);
      console.log(`  - Description: "${event.data.description}"`);
      console.log(`  - Price: $${event.data.price}`);
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Stock: ${event.data.stock}`);
      console.log(`  - Category: ${event.data.category}`);
      console.log(`  - Image URL: ${event.data.imageUrl}`);
      console.log(`  - Created At: ${new Date(event.data.createdAt).toLocaleString()}`);
    } else if (event.eventType === 'item.updated') {
      console.log('Item Updated:');
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Updated Fields: ${event.data.updatedFields?.join(', ')}`);
      console.log('  - Previous Data:', JSON.stringify(event.data.previousData, null, 4));
      console.log('  - New Data:', JSON.stringify(event.data.newData, null, 4));
      console.log(`  - Updated At: ${new Date(event.data.updatedAt).toLocaleString()}`);
    } else if (event.eventType === 'item.deleted') {
      console.log('Item Deleted:');
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Name: "${event.data.name}"`);
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Reason: ${event.data.reason}`);
      console.log(`  - Deleted At: ${new Date(event.data.deletedAt).toLocaleString()}`);
    } else if (event.eventType === 'item.viewed') {
      console.log('Item Viewed:');
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Name: "${event.data.name}"`);
      console.log(`  - Price: $${event.data.price}`);
      console.log(`  - Store ID: ${event.data.storeId}`);
      console.log(`  - Viewer ID: ${event.data.viewerId || 'Anonymous'}`);
      console.log(`  - View Count: ${event.data.viewCount}`);
      console.log(`  - Viewed At: ${new Date(event.data.viewedAt).toLocaleString()}`);
    } else if (event.eventType === 'item.stock.updated') {
      console.log('Item Stock Updated:');
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Name: "${event.data.name}"`);
      console.log(`  - Previous Stock: ${event.data.previousStock}`);
      console.log(`  - New Stock: ${event.data.newStock}`);
      console.log(`  - Change: ${event.data.stockChange > 0 ? '+' : ''}${event.data.stockChange}`);
      console.log(`  - Reason: ${event.data.reason}`);
      console.log(`  - Updated At: ${new Date(event.data.updatedAt).toLocaleString()}`);
    } else if (event.eventType === 'item.image.updated') {
      console.log('Item Image Updated:');
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Name: "${event.data.name}"`);
      console.log(`  - Previous Image: ${event.data.previousImageUrl}`);
      console.log(`  - New Image: ${event.data.newImageUrl}`);
      console.log(`  - Updated At: ${new Date(event.data.updatedAt).toLocaleString()}`);
    } else if (event.eventType === 'item.analytics') {
      console.log('Item Analytics:');
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Total Views: ${event.data.totalViews}`);
      console.log(`  - Unique Viewers: ${event.data.uniqueViewers}`);
      console.log(`  - Conversion Rate: ${event.data.conversionRate}%`);
      console.log(`  - Average Session Time: ${event.data.avgSessionTime} minutes`);
      console.log(`  - Popular Time Slots: ${event.data.popularTimeSlots?.join(', ')}`);
      console.log(`  - Bounce Rate: ${event.data.bounceRate}%`);
    } else if (event.eventType === 'item.performance') {
      console.log('Item Performance:');
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Sales This Period: ${event.data.salesCount}`);
      console.log(`  - Revenue This Period: $${event.data.revenue}`);
      console.log(`  - View-to-Purchase Ratio: ${event.data.viewToPurchaseRatio}%`);
      console.log(`  - Customer Satisfaction: ${event.data.customerSatisfaction}/5`);
      console.log(`  - Return Rate: ${event.data.returnRate}%`);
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
const testConsumer = new ItemTestConsumer();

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

console.log('Item Test Consumer started');
console.log('Topics being monitored:');
console.log(`- ${Topics.ITEM_EVENTS} (item management and analytics events)`);
console.log('\nEvent Types to Watch:');
console.log('- item.created (new product listings)');
console.log('- item.updated (product information changes)');
console.log('- item.deleted (product removal)');
console.log('- item.viewed (product page views)');
console.log('- item.stock.updated (inventory changes)');
console.log('- item.image.updated (product image changes)');
console.log('- item.analytics (product performance analytics)');
console.log('- item.performance (sales and conversion metrics)');
console.log('\nPress Ctrl+C to stop the consumer\n');

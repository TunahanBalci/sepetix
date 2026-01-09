const { Kafka } = require('kafkajs');

const Topics = {
  CART_EVENTS: 'sepetix.cart.events'
};

class CartTestConsumer {
  constructor() {
    this.kafka = new Kafka({
      clientId: 'cart-test-consumer',
            brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    this.consumer = this.kafka.consumer({ groupId: 'cart-test-group' });
  }

  async initialize() {
    try {
      await this.consumer.connect();
      console.log('Cart test consumer connected to Kafka');
      
      // Subscribe to cart events topic
      await this.consumer.subscribe({ topic: Topics.CART_EVENTS, fromBeginning: false });
      
      // Start consuming messages
      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const event = JSON.parse(message.value.toString());
            await this.handleCartEvent(event);
          } catch (error) {
            console.error('Error processing cart event:', error);
          }
        },
      });
      
      console.log(`Subscribed to topics: ${Topics.CART_EVENTS}`);
      console.log('Listening for cart events...\n');
      
    } catch (error) {
      console.error('Failed to initialize cart test consumer:', error);
      throw error;
    }
  }

  async handleCartEvent(event) {
    console.log('\n=== CART EVENT ===');
    console.log('Topic:', Topics.CART_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Cart ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    
    // Format specific event data based on type
    if (event.eventType === 'cart.item.added') {
      console.log('Item Added to Cart:');
      console.log(`  - Cart ID: ${event.data.cartId}`);
      console.log(`  - Customer ID: ${event.data.customerId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Quantity: ${event.data.quantity}`);
      console.log(`  - Price per Item: $${event.data.pricePerItem}`);
      console.log(`  - Total Price: $${event.data.totalPrice}`);
    } else if (event.eventType === 'cart.item.updated') {
      console.log('Cart Item Updated:');
      console.log(`  - Cart ID: ${event.data.cartId}`);
      console.log(`  - Customer ID: ${event.data.customerId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Previous Quantity: ${event.data.previousQuantity}`);
      console.log(`  - New Quantity: ${event.data.newQuantity}`);
      console.log(`  - Price per Item: $${event.data.pricePerItem}`);
      console.log(`  - New Total: $${event.data.newTotal}`);
    } else if (event.eventType === 'cart.item.removed') {
      console.log('Item Removed from Cart:');
      console.log(`  - Cart ID: ${event.data.cartId}`);
      console.log(`  - Customer ID: ${event.data.customerId}`);
      console.log(`  - Item ID: ${event.data.itemId}`);
      console.log(`  - Removed Quantity: ${event.data.quantity}`);
      console.log(`  - Removed Value: $${event.data.removedValue}`);
    } else if (event.eventType === 'cart.cleared') {
      console.log('Cart Cleared:');
      console.log(`  - Cart ID: ${event.data.cartId}`);
      console.log(`  - Customer ID: ${event.data.customerId}`);
      console.log(`  - Items Removed: ${event.data.itemCount}`);
      console.log(`  - Total Value Cleared: $${event.data.totalValue}`);
    } else if (event.eventType === 'cart.viewed') {
      console.log('Cart Viewed:');
      console.log(`  - Cart ID: ${event.data.cartId}`);
      console.log(`  - Customer ID: ${event.data.customerId}`);
      console.log(`  - Items in Cart: ${event.data.itemCount}`);
      console.log(`  - Total Value: $${event.data.totalValue}`);
    } else if (event.eventType === 'cart.analytics') {
      console.log('Cart Analytics:');
      console.log(`  - Customer ID: ${event.data.customerId}`);
      console.log(`  - Session Duration: ${event.data.sessionDuration} minutes`);
      console.log(`  - Items Added: ${event.data.itemsAdded}`);
      console.log(`  - Items Removed: ${event.data.itemsRemoved}`);
      console.log(`  - Cart Value: $${event.data.cartValue}`);
      console.log(`  - Conversion Likelihood: ${event.data.conversionLikelihood}`);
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
const testConsumer = new CartTestConsumer();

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

console.log('Cart Test Consumer started');
console.log('Topics being monitored:');
console.log(`- ${Topics.CART_EVENTS} (cart management and analytics events)`);
console.log('\nEvent Types to Watch:');
console.log('- cart.item.added (items added to cart)');
console.log('- cart.item.updated (cart item quantity changes)');
console.log('- cart.item.removed (items removed from cart)');
console.log('- cart.cleared (cart completely cleared)');
console.log('- cart.viewed (cart access/viewing)');
console.log('- cart.analytics (shopping behavior analytics)');
console.log('\nPress Ctrl+C to stop the consumer\n');

const { KafkaClient, Topics } = require('../../shared/kafka');

class OrderTestConsumer {
  constructor() {
    this.kafkaClient = new KafkaClient({
      clientId: 'order-test-consumer',
      brokers: [process.env.KAFKA_BROKER || 'localhost:9092'],
      groupId: 'order-test-group'
    });
  }

  async initialize() {
    try {
      await this.kafkaClient.connect();
      console.log('Order test consumer connected to Kafka');
      
      // Subscribe to order events topic
      await this.kafkaClient.subscribe(Topics.ORDER_EVENTS, this.handleOrderEvent.bind(this));
      
      // Subscribe to payment events topic
      await this.kafkaClient.subscribe(Topics.PAYMENT_EVENTS, this.handlePaymentEvent.bind(this));
      
      // Subscribe to inventory events topic
      await this.kafkaClient.subscribe(Topics.INVENTORY_EVENTS, this.handleInventoryEvent.bind(this));
      
      console.log(`Subscribed to topics: ${Topics.ORDER_EVENTS}, ${Topics.PAYMENT_EVENTS}, ${Topics.INVENTORY_EVENTS}`);
      console.log('Listening for order events...\n');
      
    } catch (error) {
      console.error('Failed to initialize order test consumer:', error);
      throw error;
    }
  }

  async handleOrderEvent(event) {
    console.log('\n=== ORDER EVENT ===');
    console.log('Topic:', Topics.ORDER_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Order ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    console.log('Data:', JSON.stringify(event.data, null, 2));
    console.log('==================\n');
  }

  async handlePaymentEvent(event) {
    console.log('\n=== PAYMENT EVENT ===');
    console.log('Topic:', Topics.PAYMENT_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Entity ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    console.log('Data:', JSON.stringify(event.data, null, 2));
    console.log('====================\n');
  }

  async handleInventoryEvent(event) {
    console.log('\n=== INVENTORY EVENT ===');
    console.log('Topic:', Topics.INVENTORY_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Entity ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    console.log('Data:', JSON.stringify(event.data, null, 2));
    console.log('======================\n');
  }

  async disconnect() {
    if (this.kafkaClient) {
      await this.kafkaClient.disconnect();
    }
  }
}

// Initialize and start the test consumer
const testConsumer = new OrderTestConsumer();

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

console.log('Order Test Consumer started');
console.log('Topics being monitored:');
console.log(`- ${Topics.ORDER_EVENTS} (order lifecycle events)`);
console.log(`- ${Topics.PAYMENT_EVENTS} (payment-related events)`);
console.log(`- ${Topics.INVENTORY_EVENTS} (inventory and stock events)`);
console.log('\nPress Ctrl+C to stop the consumer\n');

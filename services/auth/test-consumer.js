const { KafkaClient, Topics } = require('../../shared/kafka');

class AuthTestConsumer {
  constructor() {
    this.kafkaClient = new KafkaClient({
      clientId: 'auth-test-consumer',
      brokers: [process.env.KAFKA_BROKER || 'localhost:9092'],
      groupId: 'auth-test-group'
    });
  }

  async initialize() {
    try {
      await this.kafkaClient.connect();
      console.log('Auth test consumer connected to Kafka');
      
      // Subscribe to user events topic
      await this.kafkaClient.subscribe(Topics.USER_EVENTS, this.handleUserEvent.bind(this));
      
      // Subscribe to system events topic
      await this.kafkaClient.subscribe(Topics.SYSTEM_EVENTS, this.handleSystemEvent.bind(this));
      
      console.log(`Subscribed to topics: ${Topics.USER_EVENTS}, ${Topics.SYSTEM_EVENTS}`);
      console.log('Listening for auth events...\n');
      
    } catch (error) {
      console.error('Failed to initialize auth test consumer:', error);
      throw error;
    }
  }

  async handleUserEvent(event) {
    console.log('\n=== USER EVENT ===');
    console.log('Topic:', Topics.USER_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Entity ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    console.log('Data:', JSON.stringify(event.data, null, 2));
    console.log('=================\n');
  }

  async handleSystemEvent(event) {
    console.log('\n=== SYSTEM EVENT ===');
    console.log('Topic:', Topics.SYSTEM_EVENTS);
    console.log('Event Type:', event.eventType);
    console.log('Entity ID:', event.entityId);
    console.log('Timestamp:', new Date(event.timestamp).toLocaleString());
    console.log('Data:', JSON.stringify(event.data, null, 2));
    console.log('==================\n');
  }

  async disconnect() {
    if (this.kafkaClient) {
      await this.kafkaClient.disconnect();
    }
  }
}

// Initialize and start the test consumer
const testConsumer = new AuthTestConsumer();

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

console.log('Auth Test Consumer started');
console.log('Topics being monitored:');
console.log(`- ${Topics.USER_EVENTS} (user authentication events)`);
console.log(`- ${Topics.SYSTEM_EVENTS} (security and system events)`);
console.log('\nPress Ctrl+C to stop the consumer\n');

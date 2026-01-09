const KafkaClient = require('./shared/kafka/client');

const kafkaClient = new KafkaClient({
  clientId: 'topic-initializer',
  brokers: [process.env.KAFKA_BROKER || 'localhost:9092']
});

const topics = [
  'sepetix.item.requests',
  'sepetix.item.responses',
  'sepetix.item.events',
  'sepetix.cart.events',
  'sepetix.saved.events',
  'sepetix.user.events',
  'sepetix.frontend.requests'
];

async function createTopics() {
  try {
    console.log('Creating Kafka topics...');
    
    for (const topic of topics) {
      try {
        await kafkaClient.createTopic(topic, 1, 1);
        console.log(`✓ Topic created: ${topic}`);
      } catch (error) {
        if (error.code === 36) { // Topic already exists
          console.log(`✓ Topic already exists: ${topic}`);
        } else {
          console.error(`✗ Failed to create topic ${topic}:`, error.message);
        }
      }
    }
    
    console.log('Topic initialization completed!');
    
  } catch (error) {
    console.error('Error during topic initialization:', error);
    process.exit(1);
  } finally {
    process.exit(0);
  }
}

createTopics();

const { Kafka } = require('kafkajs');
const { v4: uuidv4 } = require('uuid');

class KafkaClient {
  constructor(options = {}) {
    this.clientId = options.clientId || 'sepetix-service';
    this.brokers = options.brokers || [process.env.KAFKA_BROKER || 'localhost:9092'];
    
    this.kafka = new Kafka({
      clientId: this.clientId,
      brokers: this.brokers,
    });

    this.producer = null;
    this.consumer = null;
    this.isConnected = false;
  }

  async connect() {
    try {
      if (!this.producer) {
        this.producer = this.kafka.producer();
        await this.producer.connect();
      }
      this.isConnected = true;
      console.log(`Kafka producer connected for ${this.clientId}`);
    } catch (error) {
      console.error('Failed to connect Kafka producer:', error);
      throw error;
    }
  }

  async disconnect() {
    try {
      if (this.producer) {
        await this.producer.disconnect();
        this.producer = null;
      }
      if (this.consumer) {
        await this.consumer.disconnect();
        this.consumer = null;
      }
      this.isConnected = false;
      console.log(`Kafka client disconnected for ${this.clientId}`);
    } catch (error) {
      console.error('Failed to disconnect Kafka client:', error);
    }
  }

  async publishEvent(topic, event) {
    if (!this.isConnected || !this.producer) {
      await this.connect();
    }

    try {
      const message = {
        key: event.aggregateId || uuidv4(),
        value: JSON.stringify({
          ...event,
          eventId: event.eventId || uuidv4(),
          timestamp: event.timestamp || new Date().toISOString(),
          version: event.version || '1.0.0',
          source: this.clientId
        }),
        headers: {
          'content-type': 'application/json',
          'event-type': event.eventType,
          'source': this.clientId
        }
      };

      const result = await this.producer.send({
        topic,
        messages: [message]
      });

      console.log(`Event published to topic ${topic}:`, {
        eventType: event.eventType,
        eventId: event.eventId || 'auto-generated',
        partition: result[0].partition,
        offset: result[0].offset
      });

      return result;
    } catch (error) {
      console.error(`Failed to publish event to topic ${topic}:`, error);
      throw error;
    }
  }

  async createConsumer(groupId, topics, handler) {
    try {
      this.consumer = this.kafka.consumer({ groupId });
      await this.consumer.connect();
      await this.consumer.subscribe({ topics: Array.isArray(topics) ? topics : [topics] });

      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const event = JSON.parse(message.value.toString());
            const eventType = message.headers['event-type']?.toString();
            const source = message.headers['source']?.toString();

            console.log(`Received event from topic ${topic}:`, {
              eventType,
              source,
              partition,
              offset: message.offset
            });

            await handler({
              topic,
              partition,
              offset: message.offset,
              key: message.key?.toString(),
              event,
              eventType,
              source,
              headers: message.headers
            });
          } catch (error) {
            console.error(`Error processing message from topic ${topic}:`, error);
            // Depending on your error handling strategy, you might want to:
            // - Commit the offset anyway to skip the problematic message
            // - Let the error bubble up to trigger a retry
            // - Send to a dead letter queue
            throw error;
          }
        },
      });

      console.log(`Consumer created for group ${groupId}, subscribed to topics:`, topics);
    } catch (error) {
      console.error('Failed to create consumer:', error);
      throw error;
    }
  }

  async getTopics() {
    try {
      const admin = this.kafka.admin();
      await admin.connect();
      const topics = await admin.listTopics();
      await admin.disconnect();
      return topics;
    } catch (error) {
      console.error('Failed to get topics:', error);
      throw error;
    }
  }

  async createTopic(topicName, numPartitions = 1, replicationFactor = 1) {
    try {
      const admin = this.kafka.admin();
      await admin.connect();
      
      await admin.createTopics({
        topics: [{
          topic: topicName,
          numPartitions,
          replicationFactor
        }]
      });
      
      await admin.disconnect();
      console.log(`Topic ${topicName} created successfully`);
    } catch (error) {
      if (error.code === 36) { // Topic already exists
        console.log(`Topic ${topicName} already exists`);
      } else {
        console.error(`Failed to create topic ${topicName}:`, error);
        throw error;
      }
    }
  }
}

module.exports = KafkaClient;

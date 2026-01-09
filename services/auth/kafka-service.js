const { Kafka } = require('kafkajs');

class AuthKafkaService {
  constructor() {
    this.kafka = new Kafka({
      clientId: process.env.KAFKA_CLIENT_ID || 'auth-service',
      brokers: [process.env.KAFKA_BROKER || 'kafka:29092']
    });
    
    this.producer = this.kafka.producer();
    this.isInitialized = false;
  }

  async initialize() {
    try {
      await this.producer.connect();
      this.isInitialized = true;
      console.log('Auth Kafka service initialized successfully');
    } catch (error) {
      console.error('Failed to initialize Auth Kafka service:', error);
      throw error;
    }
  }

  async publishUserRegistered(userId, userData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = {
        eventType: 'USER_REGISTERED',
        userId,
        data: {
          userId,
          email: userData.email,
          registeredAt: new Date().toISOString(),
          registrationMethod: 'email_password',
          ...userData
        },
        timestamp: new Date().toISOString()
      };

      await this.producer.send({
        topic: 'sepetix.auth.events', // FIX: Changed topic to 'sepetix.auth.events'
        messages: [{ value: JSON.stringify(event) }]
      });
      console.log(`User registered event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish user registered event:', error);
    }
  }

  async publishUserLogin(userId, loginData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createUserEvent(EventTypes.USER_LOGIN, userId, {
        userId,
        email: loginData.email,
        loginAt: new Date().toISOString(),
        ipAddress: loginData.ipAddress || 'unknown',
        userAgent: loginData.userAgent || 'unknown',
        sessionId: loginData.sessionId,
        loginMethod: 'email_password',
        ...loginData
      });
      await this.kafkaClient.publishEvent(Topics.USER_EVENTS, event);
      console.log(`User login event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish user login event:', error);
    }
  }

  async publishUserLogout(userId, logoutData = {}) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createUserEvent(EventTypes.USER_LOGOUT, userId, {
        userId,
        logoutAt: new Date().toISOString(),
        sessionId: logoutData.sessionId,
        logoutReason: logoutData.reason || 'user_initiated',
        ...logoutData
      });
      await this.kafkaClient.publishEvent(Topics.USER_EVENTS, event);
      console.log(`User logout event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish user logout event:', error);
    }
  }

  async publishPasswordReset(userId, resetData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createEvent('user.password.reset', userId, {
        userId,
        email: resetData.email,
        resetAt: new Date().toISOString(),
        ipAddress: resetData.ipAddress || 'unknown',
        ...resetData
      });
      await this.kafkaClient.publishEvent(Topics.USER_EVENTS, event);
      console.log(`Password reset event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish password reset event:', error);
    }
  }

  async publishPasswordChanged(userId, changeData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createEvent('user.password.changed', userId, {
        userId,
        changedAt: new Date().toISOString(),
        changeMethod: changeData.method || 'reset_token',
        ipAddress: changeData.ipAddress || 'unknown',
        ...changeData
      });
      await this.kafkaClient.publishEvent(Topics.USER_EVENTS, event);
      console.log(`Password changed event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish password changed event:', error);
    }
  }

  async publishEmailVerified(userId, verificationData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createEvent('user.email.verified', userId, {
        userId,
        email: verificationData.email,
        verifiedAt: new Date().toISOString(),
        verificationMethod: 'email_token',
        ...verificationData
      });
      await this.kafkaClient.publishEvent(Topics.USER_EVENTS, event);
      console.log(`Email verified event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish email verified event:', error);
    }
  }

  async publishTokenRefreshed(userId, refreshData) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createEvent('user.token.refreshed', userId, {
        userId,
        refreshedAt: new Date().toISOString(),
        ipAddress: refreshData.ipAddress || 'unknown',
        userAgent: refreshData.userAgent || 'unknown',
        ...refreshData
      });
      await this.kafkaClient.publishEvent(Topics.USER_EVENTS, event);
      console.log(`Token refreshed event published for user: ${userId}`);
    } catch (error) {
      console.error('Failed to publish token refreshed event:', error);
    }
  }

  // Security events
  async publishSecurityEvent(eventType, data) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createEvent(eventType, 'security', {
        timestamp: new Date().toISOString(),
        ...data
      });
      await this.kafkaClient.publishEvent(Topics.SYSTEM_EVENTS, event);
      console.log(`Security event published: ${eventType}`);
    } catch (error) {
      console.error('Failed to publish security event:', error);
    }
  }

  async publishFailedLogin(email, failureData) {
    await this.publishSecurityEvent('auth.login.failed', {
      email,
      reason: failureData.reason || 'invalid_credentials',
      ipAddress: failureData.ipAddress || 'unknown',
      userAgent: failureData.userAgent || 'unknown',
      attemptedAt: new Date().toISOString()
    });
  }

  async publishSuspiciousActivity(activityType, data) {
    await this.publishSecurityEvent('auth.suspicious.activity', {
      activityType,
      ...data
    });
  }

  // Analytics events
  async publishAuthAnalytics(eventType, data) {
    if (!this.isInitialized) {
      console.warn('Kafka service not initialized, skipping event publication');
      return;
    }

    try {
      const event = createEvent(eventType, 'analytics', {
        timestamp: new Date().toISOString(),
        ...data
      });
      await this.kafkaClient.publishEvent(Topics.USER_EVENTS, event);
    } catch (error) {
      console.error('Failed to publish auth analytics event:', error);
    }
  }

  async disconnect() {
    try {
      if (this.producer) {
        await this.producer.disconnect();
      }
      console.log('Auth Kafka service disconnected');
    } catch (error) {
      console.error('Error disconnecting Auth Kafka service:', error);
    }
  }
}

module.exports = AuthKafkaService;
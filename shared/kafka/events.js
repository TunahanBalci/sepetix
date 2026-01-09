// Event types for the Sepetix e-commerce platform
const EventTypes = {
  // User events
  USER_CREATED: 'user.created',
  USER_REGISTERED: 'user.registered',
  USER_UPDATED: 'user.updated',
  USER_DELETED: 'user.deleted',
  USER_PROFILE_VIEWED: 'user.profile.viewed',
  USER_LOGIN: 'user.login',
  USER_LOGOUT: 'user.logout',
  USER_LOGGED_IN: 'user.logged.in',
  USER_LOGGED_OUT: 'user.logged.out',
  USER_ADDRESS_CREATED: 'user.address.created',
  USER_ADDRESS_UPDATED: 'user.address.updated',
  USER_ADDRESS_DELETED: 'user.address.deleted',
  USER_ADDRESSES_VIEWED: 'user.addresses.viewed',

  // Item events
  ITEM_CREATED: 'item.created',
  ITEM_UPDATED: 'item.updated',
  ITEM_DELETED: 'item.deleted',
  ITEM_VIEWED: 'item.viewed',
  ITEM_DETAILS_REQUESTED: 'item.details.requested',
  ITEM_DETAILS_RESPONSE: 'item.details.response',
  ITEM_STOCK_UPDATED: 'item.stock.updated',
  ITEM_IMAGE_UPDATED: 'item.image.updated',
  ITEM_IMAGE_UPLOADED: 'item.image.uploaded',
  ITEM_IMAGES_DELETED: 'item.images.deleted',
  ITEM_IMAGES_UPLOAD_REQUESTED: 'item.images.upload.requested',
  ITEM_IMAGES_UPLOADED: 'item.images.uploaded',
  ITEM_IMAGES_UPLOAD_FAILED: 'item.images.upload.failed',
  ITEM_IMAGES_UPDATED: 'item.images.updated',

  // Cart events
  CART_ITEM_ADDED: 'cart.item.added',
  CART_ITEM_REMOVED: 'cart.item.removed',
  CART_ITEM_UPDATED: 'cart.item.updated',
  CART_CLEARED: 'cart.cleared',

  // Order events
  ORDER_CREATED: 'order.created',
  ORDER_UPDATED: 'order.updated',
  ORDER_CANCELLED: 'order.cancelled',
  ORDER_COMPLETED: 'order.completed',
  ORDER_SHIPPED: 'order.shipped',
  ORDER_DELIVERED: 'order.delivered',

  // Payment events
  PAYMENT_INITIATED: 'payment.initiated',
  PAYMENT_COMPLETED: 'payment.completed',
  PAYMENT_FAILED: 'payment.failed',
  PAYMENT_REFUNDED: 'payment.refunded',

  // Review events
  REVIEW_CREATED: 'review.created',
  REVIEW_UPDATED: 'review.updated',
  REVIEW_DELETED: 'review.deleted',

  // Inventory events
  INVENTORY_UPDATED: 'inventory.updated',
  INVENTORY_LOW_STOCK: 'inventory.low.stock',
  INVENTORY_OUT_OF_STOCK: 'inventory.out.of.stock',

  // Store events
  STORE_CREATED: 'store.created',
  STORE_UPDATED: 'store.updated',
  STORE_DELETED: 'store.deleted',
  STORE_ANALYTICS: 'store.analytics',
  USER_CONVERTED_TO_STORE: 'user.converted.to.store',

  // Saved items events
  ITEM_SAVED: 'item.saved',
  ITEM_UNSAVED: 'item.unsaved',

  // Filter events
  FILTER_CREATED: 'filter.created',
  FILTER_DELETED: 'filter.deleted',
  FILTER_ITEM_ADDED: 'filter.item.added',
  FILTER_ITEM_REMOVED: 'filter.item.removed',
  FILTER_APPLIED: 'filter.applied',

  // Metric events
  METRIC_CREATED: 'metric.created',
  METRIC_UPDATED: 'metric.updated',
  METRIC_DELETED: 'metric.deleted',
  ITEM_PURCHASED: 'item.purchased', // For updating purchase metrics

  // System events
  SYSTEM_HEALTH_CHECK: 'system.health.check',
  SYSTEM_ERROR: 'system.error'
};

// Topics for organizing events
const Topics = {
  USER_EVENTS: 'sepetix.user.events',
  ITEM_EVENTS: 'sepetix.item.events',
  CART_EVENTS: 'sepetix.cart.events',
  ORDER_EVENTS: 'sepetix.order.events',
  PAYMENT_EVENTS: 'sepetix.payment.events',
  REVIEW_EVENTS: 'sepetix.review.events',
  INVENTORY_EVENTS: 'sepetix.inventory.events',
  STORE_EVENTS: 'sepetix.store.events',
  SAVED_EVENTS: 'sepetix.saved.events',
  FILTER_EVENTS: 'sepetix.filter.events',
  METRIC_EVENTS: 'sepetix.metric.events',
  SYSTEM_EVENTS: 'sepetix.system.events'
};

// Helper functions for creating events
const createEvent = (eventType, aggregateId, data, version = '1.0.0') => {
  return {
    eventType,
    aggregateId,
    data,
    version,
    timestamp: new Date().toISOString()
  };
};

const createUserEvent = (eventType, userId, userData) => {
  return createEvent(eventType, userId, userData);
};

const createItemEvent = (eventType, itemId, itemData) => {
  return createEvent(eventType, itemId, itemData);
};

const createOrderEvent = (eventType, orderId, orderData) => {
  return createEvent(eventType, orderId, orderData);
};

const createCartEvent = (eventType, cartId, cartData) => {
  return createEvent(eventType, cartId, cartData);
};

const createMetricEvent = (eventType, metricId, metricData) => {
  return createEvent(eventType, metricId, metricData);
};

const createFilterEvent = (eventType, filterId, filterData) => {
  return createEvent(eventType, filterId, filterData);
};

const createStoreEvent = (eventType, storeId, storeData) => {
  return createEvent(eventType, storeId, storeData);
};

const createSavedEvent = (eventType, savedId, savedData) => {
  return createEvent(eventType, savedId, savedData);
};

module.exports = {
  EventTypes,
  Topics,
  createEvent,
  createUserEvent,
  createItemEvent,
  createOrderEvent,
  createCartEvent,
  createMetricEvent,
  createFilterEvent,
  createStoreEvent,
  createSavedEvent
};

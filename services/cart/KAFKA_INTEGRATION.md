# Cart Service Kafka Integration

The Cart Service is fully integrated with Apache Kafka for event-driven communication. This service publishes events for all cart operations and consumes item/user events for cleanup operations.

## Published Events

### Cart Events (Topic: `sepetix.cart.events`)

| Event Type | Trigger | Data Included |
|------------|---------|---------------|
| `cart.item.added` | Item added to cart (new or quantity update) | User ID, cart ID, item ID, quantity, action type |
| `cart.item.removed` | Item removed from cart | User ID, cart ID, item ID |
| `cart.item.updated` | Item quantity explicitly updated | User ID, cart ID, item ID, previous/new quantity |
| `cart.cleared` | Cart emptied (checkout or manual) | User ID, cart ID, cleared items, reason |
| `cart.viewed` | Cart contents viewed | User ID, cart ID, item count, items list |
| `cart.abandonment.analytics` | Cart abandonment detected | User ID, cart ID, abandonment metrics |

## Consumed Events

### External Events

| Topic | Event Type | Action | Purpose |
|-------|------------|--------|---------|
| `sepetix.item.events` | `item.deleted` | Clean up cart items | Remove deleted items from all carts |
| `sepetix.user.events` | `user.deleted` | Clean up user cart | Remove cart for deleted users |

## Event Examples

### Cart Item Added Event
```json
{
  "eventType": "cart.item.added",
  "aggregateId": "user-uuid",
  "timestamp": "2025-08-01T12:00:00.000Z",
  "data": {
    "userId": "user-uuid",
    "cartId": "cart-uuid",
    "itemId": "item-uuid",
    "quantity": 2,
    "action": "item_added",
    "addedAt": "2025-08-01T12:00:00.000Z"
  }
}
```

### Cart Item Updated Event
```json
{
  "eventType": "cart.item.updated",
  "aggregateId": "user-uuid",
  "timestamp": "2025-08-01T12:00:00.000Z",
  "data": {
    "userId": "user-uuid",
    "cartId": "cart-uuid",
    "itemId": "item-uuid",
    "previousQuantity": 2,
    "newQuantity": 5,
    "quantityChange": 3,
    "updatedAt": "2025-08-01T12:00:00.000Z"
  }
}
```

### Cart Cleared Event
```json
{
  "eventType": "cart.cleared",
  "aggregateId": "user-uuid",
  "timestamp": "2025-08-01T12:00:00.000Z",
  "data": {
    "userId": "user-uuid",
    "cartId": "cart-uuid",
    "clearedItems": [
      {"item_id": "item-1", "quantity": 2},
      {"item_id": "item-2", "quantity": 1}
    ],
    "totalItems": 2,
    "clearReason": "checkout",
    "clearedAt": "2025-08-01T12:00:00.000Z"
  }
}
```

## API Endpoints & Events

| Endpoint | Method | Events Published |
|----------|--------|-----------------|
| `POST /:userId/items` | POST | `cart.item.added` or `cart.item.updated` |
| `DELETE /:userId/items/:itemId` | DELETE | `cart.item.removed` |
| `PUT /:userId/items/:itemId` | PUT | `cart.item.updated` |
| `GET /:userId` | GET | `cart.viewed` |
| `POST /:userId/checkout` | POST | `cart.cleared` |
| `DELETE /:userId/clear` | DELETE | `cart.cleared` |

## Consumer Integration Examples

### React to Cart Events (Order Service)
```javascript
await kafkaClient.createConsumer('order-service', Topics.CART_EVENTS, async ({ event, eventType }) => {
  if (eventType === EventTypes.CART_CLEARED && event.data.clearReason === 'checkout') {
    // Create order from checkout event
    await createOrderFromCart(event.data);
  }
});
```

### React to Cart Events (Analytics Service)
```javascript
await kafkaClient.createConsumer('analytics-service', Topics.CART_EVENTS, async ({ event, eventType }) => {
  switch (eventType) {
    case EventTypes.CART_ITEM_ADDED:
      await trackItemAddedToCart(event.data);
      break;
    case EventTypes.CART_VIEWED:
      await trackCartView(event.data);
      break;
    case EventTypes.CART_CLEARED:
      await trackCartConversion(event.data);
      break;
  }
});
```

### React to Cart Events (Recommendation Service)
```javascript
await kafkaClient.createConsumer('recommendation-service', Topics.CART_EVENTS, async ({ event, eventType }) => {
  if (eventType === EventTypes.CART_ITEM_ADDED) {
    // Update recommendations based on cart contents
    await updateRecommendations(event.data.userId, event.data.itemId);
  }
});
```

### React to Cart Events (Notification Service)
```javascript
await kafkaClient.createConsumer('notification-service', Topics.CART_EVENTS, async ({ event, eventType }) => {
  if (eventType === EventTypes.CART_CLEARED && event.data.clearReason === 'checkout') {
    // Send order confirmation
    await sendOrderConfirmation(event.data.userId, event.data.clearedItems);
  }
});
```

## Testing

Test the Kafka integration by:

1. **Start the test consumer**:
   ```bash
   node scripts/test-cart-kafka.js
   ```

2. **Perform cart operations** via API:
   ```bash
   # Add item to cart
   curl -X POST http://localhost:3002/user-uuid/items \
     -H "Content-Type: application/json" \
     -d '{"item_id":"item-uuid","quantity":2}'
   
   # View cart (triggers cart.viewed event)
   curl http://localhost:3002/user-uuid
   
   # Update item quantity
   curl -X PUT http://localhost:3002/user-uuid/items/item-uuid \
     -H "Content-Type: application/json" \
     -d '{"quantity":5}'
   
   # Remove item from cart
   curl -X DELETE http://localhost:3002/user-uuid/items/item-uuid
   
   # Checkout (triggers cart.cleared event)
   curl -X POST http://localhost:3002/user-uuid/checkout
   
   # Clear cart manually
   curl -X DELETE http://localhost:3002/user-uuid/clear
   ```

3. **Monitor events** in the test consumer output and Kafka UI

## Business Use Cases

The cart service events enable powerful business features:

### E-commerce Analytics
- **Conversion tracking** → Monitor cart-to-order conversion rates
- **Abandonment analysis** → Identify when and why customers abandon carts
- **Popular items** → Track which items are added to carts most frequently
- **Quantity patterns** → Analyze typical purchase quantities

### Personalization
- **Recommendation engine** → Suggest items based on cart contents
- **Cross-selling** → Recommend complementary items
- **Pricing optimization** → Dynamic pricing based on cart behavior

### Marketing Automation
- **Abandoned cart emails** → Re-engage customers who left items in cart
- **Inventory alerts** → Notify when cart items go out of stock
- **Promotional targeting** → Offer discounts based on cart value

### Operations
- **Inventory planning** → Predict demand based on cart additions
- **Performance monitoring** → Track cart service health and usage
- **A/B testing** → Measure impact of cart UI changes

## Configuration

The cart service uses these Kafka environment variables:

```env
KAFKA_BROKER=kafka:29092
KAFKA_CLIENT_ID=cart-service
```

## Error Handling

- Kafka failures don't break the main API functionality
- Events are published asynchronously with error logging
- Failed event publications are logged but don't affect response
- Consumer failures are logged and retried automatically
- Graceful shutdown ensures Kafka connections are properly closed
- External event failures don't affect cart operations

## Performance Considerations

1. **Async Publishing**: All events are published asynchronously to avoid blocking API responses
2. **Batch Operations**: Multiple cart changes in quick succession are handled efficiently
3. **Consumer Groups**: Use appropriate consumer groups for scaling
4. **Event Deduplication**: Design consumers to handle duplicate events gracefully
5. **Circuit Breakers**: Implement circuit breakers for external service calls triggered by events

## Best Practices

1. **Event Ordering**: Cart events are ordered by timestamp for proper sequencing
2. **Idempotent Operations**: Design consumers to handle duplicate events gracefully
3. **Error Recovery**: Implement retry logic for failed event processing
4. **Data Consistency**: Use database transactions before publishing events
5. **Schema Evolution**: Maintain backward compatibility in event schemas
6. **Monitoring**: Track event publishing success rates and consumer lag

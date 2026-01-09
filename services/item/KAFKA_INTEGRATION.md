# Item Service Kafka Integration

The Item Service is fully integrated with Apache Kafka for event-driven communication. This service publishes events for all item lifecycle operations and inventory management.

## Published Events

### Item Events (Topic: `sepetix.item.events`)

| Event Type | Trigger | Data Included |
|------------|---------|---------------|
| `item.created` | New item created | Item details, images, stock |
| `item.updated` | Item details updated | Updated fields, item ID |
| `item.deleted` | Item deleted | Deleted item details, timestamp |
| `item.viewed` | Item details requested | Item ID, store ID, view timestamp |

### Inventory Events (Topic: `sepetix.inventory.events`)

| Event Type | Trigger | Data Included |
|------------|---------|---------------|
| `item.stock.updated` | Stock level changed | Previous/current stock, reason |
| `inventory.low.stock` | Stock below threshold (≤10) | Current stock, threshold |
| `inventory.out.of.stock` | Stock reaches zero | Item details, alert level |

## Event Examples

### Item Created Event
```json
{
  "eventType": "item.created",
  "aggregateId": "item-uuid",
  "timestamp": "2025-08-01T12:00:00.000Z",
  "data": {
    "id": "item-uuid",
    "store_id": "store-uuid",
    "title": "Product Name",
    "description": "Product description",
    "stock": 100,
    "main_image_url": "https://...",
    "additional_images_count": 3
  }
}
```

### Stock Updated Event
```json
{
  "eventType": "item.stock.updated",
  "aggregateId": "item-uuid",
  "timestamp": "2025-08-01T12:00:00.000Z",
  "data": {
    "itemId": "item-uuid",
    "storeId": "store-uuid",
    "title": "Product Name",
    "previousStock": 15,
    "currentStock": 10,
    "amountReduced": 5,
    "reason": "purchase"
  }
}
```

### Low Stock Alert
```json
{
  "eventType": "inventory.low.stock",
  "aggregateId": "item-uuid",
  "timestamp": "2025-08-01T12:00:00.000Z",
  "data": {
    "itemId": "item-uuid",
    "currentStock": 8,
    "threshold": 10,
    "alertLevel": "warning"
  }
}
```

## API Endpoints & Events

| Endpoint | Method | Events Published |
|----------|--------|-----------------|
| `GET /:id` | GET | `item.viewed` |
| `POST /create` | POST | `item.created` |
| `POST /:id/update` | POST | `item.updated` |
| `POST /:id/delete` | POST | `item.deleted` |
| `POST /:id/reduce-stock` | POST | `item.stock.updated`, `inventory.low.stock`*, `inventory.out.of.stock`* |
| `POST /:id/update-stock` | POST | `item.stock.updated`, `inventory.low.stock`*, `inventory.out.of.stock`* |

*Published conditionally based on stock levels

## Consumer Integration Examples

### React to Item Creation (Metric Service)
```javascript
await kafkaClient.createConsumer('metric-service', Topics.ITEM_EVENTS, async ({ event, eventType }) => {
  if (eventType === EventTypes.ITEM_CREATED) {
    // Initialize metrics for new item
    await createMetricRecord(event.aggregateId);
  }
});
```

### React to Stock Changes (Notification Service)
```javascript
await kafkaClient.createConsumer('notification-service', Topics.INVENTORY_EVENTS, async ({ event, eventType }) => {
  if (eventType === EventTypes.INVENTORY_LOW_STOCK) {
    // Send alert to store owner
    await sendLowStockAlert(event.data);
  } else if (eventType === EventTypes.INVENTORY_OUT_OF_STOCK) {
    // Send critical alert
    await sendCriticalStockAlert(event.data);
  }
});
```

### React to Item Views (Analytics Service)
```javascript
await kafkaClient.createConsumer('analytics-service', Topics.ITEM_EVENTS, async ({ event, eventType }) => {
  if (eventType === EventTypes.ITEM_VIEWED) {
    // Track item view for analytics
    await recordItemView(event.data);
  }
});
```

## Testing

Test the Kafka integration by:

1. **Start the test consumer**:
   ```bash
   node scripts/test-item-kafka.js
   ```

2. **Perform item operations** via API:
   ```bash
   # Create an item
   curl -X POST http://localhost:3003/create \
     -H "Content-Type: application/json" \
     -d '{"store_id":"uuid","title":"Test Item","description":"Test","main_image_url":"https://example.com/image.jpg"}'
   
   # View the item (triggers item.viewed event)
   curl http://localhost:3003/item-uuid
   
   # Reduce stock (may trigger inventory alerts)
   curl -X POST http://localhost:3003/item-uuid/reduce-stock \
     -H "Content-Type: application/json" \
     -d '{"amount": 5}'
   ```

3. **Monitor events** in the test consumer output and Kafka UI

## Configuration

The item service uses these Kafka environment variables:

```env
KAFKA_BROKER=kafka:29092
KAFKA_CLIENT_ID=item-service
```

## Error Handling

- Kafka failures don't break the main API functionality
- Events are published asynchronously with error logging
- Failed event publications are logged but don't affect response
- Graceful shutdown ensures Kafka connections are properly closed

## Best Practices

1. **Idempotent Consumers**: Design event handlers to handle duplicate events
2. **Error Recovery**: Implement retry logic for failed event processing
3. **Schema Validation**: Validate event data structure in consumers
4. **Monitoring**: Track event publishing success rates and consumer lag
5. **Alerting**: Set up alerts for inventory events in critical systems

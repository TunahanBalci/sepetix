# Item Microservice Test Suite

This directory contains comprehensive tests for the Item Microservice, covering unit tests, integration tests, and performance tests.

## Test Structure

### 1. Unit Tests (`item.unit.test.js`)
Tests individual endpoints in isolation with minimal data setup:

- **GET /api/stores/:storeId/items** - Store items with pagination
- **GET /api/items** - Item listing with filtering and sorting
- **GET /api/items/:id** - Individual item retrieval
- **POST /api/items/create** - Item creation
- **POST /api/items/:id/update** - Item updates
- **POST /api/items/:id/delete** - Item deletion
- **POST /api/items/:id/reduce-stock** - Stock reduction

### 2. Integration Tests (`item.integration.test.js`)
Tests complex scenarios involving multiple operations:

- **Complete Item Lifecycle** - Create → Read → Update → Purchase → Delete
- **Multi-Store Scenarios** - Cross-store operations and filtering
- **Pagination and Performance** - Large dataset handling
- **Complex Search and Sorting** - Advanced filtering combinations
- **Stock Management Integration** - Concurrent stock operations
- **Error Handling and Edge Cases** - Database errors and invalid inputs

### 3. Performance Tests (`item.performance.test.js`)
Tests system performance under load:

- **Response Time Tests** - Endpoint response time validation
- **Concurrent Operations** - Multiple simultaneous requests
- **Large Dataset Operations** - Performance with extensive data
- **Memory and Resource Usage** - Resource efficiency testing

### 4. Basic Tests (`basic.test.js`)
Simple health check and basic functionality validation.

## Test Database Setup

The tests use a dedicated test database configured in `setup-test-db.sh`:
- Database: `item_db_test`
- User: `user_item_test`
- Password: `test_databasepassword123`

## Running Tests

### All Tests
```bash
npm test
```

### Unit Tests Only
```bash
npm run test:unit
```

### Integration Tests Only
```bash
npm run test:integration
```

### Performance Tests Only
```bash
npm run test:performance
```

### With Coverage
```bash
npm run test:coverage
```

### Watch Mode
```bash
npm run test:watch
```

## Test Environment Setup

1. **Database Setup**: Run the test database setup script:
   ```bash
   npm run setup:test-db
   ```

2. **Environment Variables**: Create `.env` file with test database configuration:
   ```
   TEST_PG_USER=user_item_test
   TEST_PG_HOST=localhost
   TEST_PG_DATABASE=item_db_test
   TEST_PG_PASSWORD=test_databasepassword123
   TEST_PG_PORT=5432
   ```

## Test Data Management

- Tests automatically create and clean up test data
- Each test suite uses isolated data sets
- Database tables are cleaned between test runs
- Performance tests create larger datasets (200+ items)

## Performance Expectations

- **Individual item retrieval**: < 200ms
- **Paginated store items**: < 500ms
- **Search operations**: < 1000ms
- **Alphabetical sorting**: < 1500ms
- **Concurrent operations**: All complete within 3-4s
- **Stock operations**: < 100ms per operation

## Key Test Features

1. **Transaction Testing**: Verifies all write operations use transactions
2. **Validation Testing**: Tests all input validation and error handling
3. **Pagination Testing**: Verifies pagination works correctly with large datasets
4. **Search Testing**: Tests text similarity and relevance sorting
5. **Concurrency Testing**: Ensures thread-safe operations
6. **Performance Benchmarking**: Validates response times under load

## Database Schema Validation

Tests verify correct interaction with:
- `items` table (id, store_id, title, description, main_image_id, stock, timestamps)
- `item_images` table (id, item_id, image_url)
- Foreign key relationships and CASCADE operations

## Error Handling Coverage

- Invalid UUID formats
- Missing required fields
- Database constraint violations
- Insufficient stock scenarios
- Non-existent resource access
- Malformed request data

## Coverage Goals

- **Unit Tests**: 100% endpoint coverage
- **Integration Tests**: 100% workflow coverage
- **Performance Tests**: All endpoints under load
- **Error Scenarios**: All error paths tested

## Continuous Integration

Tests are designed to:
- Run in isolated environments
- Handle database setup/teardown automatically
- Provide detailed error reporting
- Complete within reasonable time limits
- Support parallel execution (with proper database isolation)

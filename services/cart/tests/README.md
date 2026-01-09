# Cart Microservice Tests

This directory contains comprehensive test suites for the cart microservice.

## Test Files

### 1. `basic.test.js`
- **Purpose**: Basic functionality tests covering core operations
- **Coverage**: Health check, add items, get cart, update quantity, remove items, checkout
- **Run with**: `npm run test:basic`

### 2. `cart.unit.test.js`
- **Purpose**: Comprehensive unit tests with detailed edge cases
- **Coverage**: 
  - Input validation (invalid UUIDs, missing fields, invalid quantities)
  - Error handling scenarios
  - Business logic validation
  - All endpoint variations
- **Run with**: `npm run test:unit`

### 3. `cart.integration.test.js`
- **Purpose**: Integration tests simulating real-world workflows
- **Coverage**:
  - Complete cart workflows
  - Multi-user scenarios
  - Database consistency checks
  - Transaction handling
  - Concurrent operations
- **Run with**: `npm run test:integration`

### 4. `cart.performance.test.js`
- **Purpose**: Performance and load testing
- **Coverage**:
  - Concurrent operations handling
  - Response time benchmarks
  - Memory usage validation
  - Database connection efficiency
  - Large cart handling
- **Run with**: `npm run test:performance`

## Setup and Configuration

### Database Setup
The tests use a dedicated test database configured in `setup-test-db.sh`:
- Database: `cart_db_test`
- User: `user_cart_test`
- Password: `test_databasepassword123`

Run the setup script before running tests:
```bash
npm run setup:test-db
```

### Test Configuration
- **Main config**: `jest.config.js` - Runs all tests except performance
- **Unit config**: `jest.unit.config.js` - Runs only unit tests
- **Performance config**: `jest.performance.config.js` - Runs only performance tests

### Test Data Cleanup
All tests use the `setup.js` file which:
- Creates test database tables
- Cleans up data between tests
- Manages database connections
- Suppresses expected error logs

## Running Tests

```bash
# Run all tests (excluding performance)
npm test

# Run specific test types
npm run test:unit
npm run test:integration
npm run test:basic
npm run test:performance

# Run all tests including performance
npm run test:all

# Run tests with coverage
npm run test:coverage

# Run tests in watch mode
npm run test:watch
```

## Test Structure

Each test suite follows this pattern:

1. **Setup**: Initialize test data (UUIDs, database connections)
2. **Test Execution**: Run the specific test scenarios
3. **Assertions**: Verify expected outcomes
4. **Cleanup**: Automatic cleanup via setup.js

## Key Testing Principles

1. **Isolation**: Each test is independent and doesn't affect others
2. **Transactions**: All database operations are tested with proper transaction handling
3. **Error Scenarios**: Comprehensive error case coverage
4. **Performance**: Response time and resource usage validation
5. **Real-world Scenarios**: Integration tests simulate actual usage patterns

## Performance Benchmarks

The performance tests include benchmarks for:
- Add operation: < 500ms
- Read operation: < 200ms
- Update operation: < 300ms
- Checkout operation: < 400ms
- 50 concurrent operations: < 5 seconds
- 100 concurrent reads: < 3 seconds

## Troubleshooting

1. **Database Connection Issues**: Ensure PostgreSQL is running and test database is set up
2. **Permission Errors**: Check that the test database user has proper permissions
3. **Test Timeouts**: Performance tests may take longer on slower systems
4. **Port Conflicts**: Ensure test database port (5432) is available

## Coverage Reports

Coverage reports are generated in the `coverage/` directory when running:
```bash
npm run test:coverage
```

The reports include:
- Line coverage
- Function coverage
- Branch coverage
- Statement coverage

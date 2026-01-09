const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { setupTestDatabase, cleanupTestDatabase, getTestPool } = require('./setup');

describe('User Microservice Integration Tests', () => {
  let testApp;

  beforeAll(async () => {
    const testPool = getTestPool();
    setPool(testPool);
    testApp = request(app);
  });

  describe('Complete User Lifecycle', () => {
    test('Should handle complete user lifecycle with addresses', async () => {
      // 1. Create a user
      const userId = uuidv4();
      const userData = {
        id: userId,
        name: 'Integration',
        surname: 'Test',
        email: 'integration.test@example.com',
        phone: '+1234567890'
      };

      const createResponse = await testApp
        .post('/api/users/create')
        .send(userData);

      expect(createResponse.status).toBe(201);
      expect(createResponse.body.user.id).toBe(userId);

      // 2. Retrieve user by ID
      const getUserResponse = await testApp.get(`/api/users/${userId}`);
      expect(getUserResponse.status).toBe(200);
      expect(getUserResponse.body.user.email).toBe(userData.email);

      // 3. Retrieve user by email
      const getUserByEmailResponse = await testApp.get(`/api/users/email/${userData.email}`);
      expect(getUserByEmailResponse.status).toBe(200);
      expect(getUserByEmailResponse.body.user.id).toBe(userId);

      // 4. Check initial addresses (should be empty)
      const getAddressesResponse = await testApp.get(`/api/users/${userId}/addresses`);
      expect(getAddressesResponse.status).toBe(200);
      expect(getAddressesResponse.body.addresses).toHaveLength(0);

      // 5. Add multiple addresses
      const addresses = [
        '123 Main Street, City, State 12345',
        '456 Oak Avenue, Town, State 67890',
        '789 Pine Lane, Village, State 13579'
      ];

      const addressIds = [];
      for (const address of addresses) {
        const addAddressResponse = await testApp
          .post(`/api/users/${userId}/address/create`)
          .send({ address });

        expect(addAddressResponse.status).toBe(201);
        addressIds.push(addAddressResponse.body.address.id);
      }

      // 6. Verify all addresses were added
      const getAllAddressesResponse = await testApp.get(`/api/users/${userId}/addresses`);
      expect(getAllAddressesResponse.status).toBe(200);
      expect(getAllAddressesResponse.body.addresses).toHaveLength(3);

      // 7. Update user information
      const updateData = {
        name: 'Updated',
        surname: 'Name',
        phone: '+9876543210'
      };

      const updateUserResponse = await testApp
        .post(`/api/users/${userId}/update`)
        .send(updateData);

      expect(updateUserResponse.status).toBe(200);
      expect(updateUserResponse.body.user.name).toBe('Updated');
      expect(updateUserResponse.body.user.phone).toBe('+9876543210');
      expect(updateUserResponse.body.user.email).toBe(userData.email); // Should remain unchanged

      // 8. Update an address
      const updatedAddress = 'Updated Address Line';
      const updateAddressResponse = await testApp
        .post(`/api/users/${userId}/address/update`)
        .send({
          addressId: addressIds[0],
          address: updatedAddress
        });

      expect(updateAddressResponse.status).toBe(200);
      expect(updateAddressResponse.body.address.address).toBe(updatedAddress);

      // 9. Delete an address
      const deleteAddressResponse = await testApp
        .post(`/api/users/${userId}/address/delete`)
        .send({ addressId: addressIds[1] });

      expect(deleteAddressResponse.status).toBe(200);

      // 10. Verify address was deleted
      const getAddressesAfterDeleteResponse = await testApp.get(`/api/users/${userId}/addresses`);
      expect(getAddressesAfterDeleteResponse.status).toBe(200);
      expect(getAddressesAfterDeleteResponse.body.addresses).toHaveLength(2);

      // 11. Delete the user (should cascade delete remaining addresses)
      const deleteUserResponse = await testApp.post(`/api/users/${userId}/delete`);
      expect(deleteUserResponse.status).toBe(200);

      // 12. Verify user and addresses are deleted
      const getUserAfterDeleteResponse = await testApp.get(`/api/users/${userId}`);
      expect(getUserAfterDeleteResponse.status).toBe(404);

      const getAddressesAfterUserDeleteResponse = await testApp.get(`/api/users/${userId}/addresses`);
      expect(getAddressesAfterUserDeleteResponse.status).toBe(404);
    });
  });

  describe('Address Limit Enforcement', () => {
    let userId;

    beforeEach(async () => {
      userId = uuidv4();
      const userData = {
        id: userId,
        name: 'Address',
        surname: 'Limit',
        email: 'address.limit@example.com',
        phone: '+1234567890'
      };

      await testApp
        .post('/api/users/create')
        .send(userData);
    });

    test('Should enforce 5 address limit per user', async () => {
      // Add 5 addresses (should succeed)
      for (let i = 1; i <= 5; i++) {
        const response = await testApp
          .post(`/api/users/${userId}/address/create`)
          .send({ address: `Address ${i}` });

        expect(response.status).toBe(201);
      }

      // Try to add 6th address (should fail)
      const response = await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: 'Address 6' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'User cannot have more than 5 addresses');

      // Verify only 5 addresses exist
      const getAddressesResponse = await testApp.get(`/api/users/${userId}/addresses`);
      expect(getAddressesResponse.body.addresses).toHaveLength(5);
    });

    test('Should allow adding address after deleting one', async () => {
      // Add 5 addresses
      const addressIds = [];
      for (let i = 1; i <= 5; i++) {
        const response = await testApp
          .post(`/api/users/${userId}/address/create`)
          .send({ address: `Address ${i}` });

        addressIds.push(response.body.address.id);
      }

      // Delete one address
      await testApp
        .post(`/api/users/${userId}/address/delete`)
        .send({ addressId: addressIds[0] });

      // Now should be able to add another address
      const response = await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: 'New Address' });

      expect(response.status).toBe(201);

      // Verify still 5 addresses total
      const getAddressesResponse = await testApp.get(`/api/users/${userId}/addresses`);
      expect(getAddressesResponse.body.addresses).toHaveLength(5);
    });
  });

  describe('Email Uniqueness Enforcement', () => {
    test('Should enforce email uniqueness across all users', async () => {
      const email = 'unique.test@example.com';

      // Create first user
      const user1Data = {
        id: uuidv4(),
        name: 'First',
        surname: 'User',
        email: email,
        phone: '+1111111111'
      };

      const createUser1Response = await testApp
        .post('/api/users/create')
        .send(user1Data);

      expect(createUser1Response.status).toBe(201);

      // Try to create second user with same email
      const user2Data = {
        id: uuidv4(),
        name: 'Second',
        surname: 'User',
        email: email,
        phone: '+2222222222'
      };

      const createUser2Response = await testApp
        .post('/api/users/create')
        .send(user2Data);

      expect(createUser2Response.status).toBe(409);
      expect(createUser2Response.body).toHaveProperty('error', 'Email already exists');
    });

    test('Should prevent updating user email to existing email', async () => {
      // Create two users
      const user1Response = await testApp
        .post('/api/users/create')
        .send({
          id: uuidv4(),
          name: 'User',
          surname: 'One',
          email: 'user1@example.com',
          phone: '+1111111111'
        });

      const user2Response = await testApp
        .post('/api/users/create')
        .send({
          id: uuidv4(),
          name: 'User',
          surname: 'Two',
          email: 'user2@example.com',
          phone: '+2222222222'
        });

      const user1Id = user1Response.body.user.id;

      // Try to update user1's email to user2's email
      const updateResponse = await testApp
        .post(`/api/users/${user1Id}/update`)
        .send({ email: 'user2@example.com' });

      expect(updateResponse.status).toBe(409);
      expect(updateResponse.body).toHaveProperty('error', 'Email already exists');
    });

    test('Should allow updating user email to a new unique email', async () => {
      const userResponse = await testApp
        .post('/api/users/create')
        .send({
          id: uuidv4(),
          name: 'Update',
          surname: 'Email',
          email: 'original@example.com',
          phone: '+1234567890'
        });

      const userId = userResponse.body.user.id;

      const updateResponse = await testApp
        .post(`/api/users/${userId}/update`)
        .send({ email: 'updated@example.com' });

      expect(updateResponse.status).toBe(200);
      expect(updateResponse.body.user.email).toBe('updated@example.com');

      // Verify by retrieving user
      const getUserResponse = await testApp.get(`/api/users/${userId}`);
      expect(getUserResponse.body.user.email).toBe('updated@example.com');
    });
  });

  describe('Database Transaction Integrity', () => {
    test('Should rollback user creation if email constraint is violated', async () => {
      // Create a user
      await testApp
        .post('/api/users/create')
        .send({
          id: uuidv4(),
          name: 'First',
          surname: 'User',
          email: 'transaction.test@example.com',
          phone: '+1111111111'
        });

      // Count users before attempting duplicate creation
      const testPool = getTestPool();
      const beforeCount = await testPool.query('SELECT COUNT(*) FROM users WHERE email = $1', ['transaction.test@example.com']);

      // Try to create duplicate user (should fail and rollback)
      const duplicateResponse = await testApp
        .post('/api/users/create')
        .send({
          id: uuidv4(),
          name: 'Duplicate',
          surname: 'User',
          email: 'transaction.test@example.com',
          phone: '+2222222222'
        });

      expect(duplicateResponse.status).toBe(409);

      // Count users after failed creation (should be same)
      const afterCount = await testPool.query('SELECT COUNT(*) FROM users WHERE email = $1', ['transaction.test@example.com']);

      expect(afterCount.rows[0].count).toBe(beforeCount.rows[0].count);
      expect(afterCount.rows[0].count).toBe('1');
    });

    test('Should rollback address creation if user does not exist', async () => {
      const testPool = getTestPool();
      const nonExistentUserId = uuidv4();

      // Count addresses before attempting creation
      const beforeCount = await testPool.query('SELECT COUNT(*) FROM addresses');

      // Try to create address for non-existent user
      const response = await testApp
        .post(`/api/users/${nonExistentUserId}/address/create`)
        .send({ address: 'Test Address' });

      expect(response.status).toBe(404);

      // Count addresses after failed creation (should be same)
      const afterCount = await testPool.query('SELECT COUNT(*) FROM addresses');

      expect(afterCount.rows[0].count).toBe(beforeCount.rows[0].count);
    });
  });

  describe('Data Validation and Sanitization', () => {
    test('Should handle special characters in user data', async () => {
      const userData = {
        id: uuidv4(),
        name: "John's",
        surname: 'O"Connor',
        email: 'special.chars@example.com',
        phone: '+1 (555) 123-4567'
      };

      const response = await testApp
        .post('/api/users/create')
        .send(userData);

      expect(response.status).toBe(201);
      expect(response.body.user.name).toBe("John's");
      expect(response.body.user.surname).toBe('O"Connor');
    });

    test('Should handle special characters in addresses', async () => {
      // Create user first
      const userResponse = await testApp
        .post('/api/users/create')
        .send({
          id: uuidv4(),
          name: 'Address',
          surname: 'Test',
          email: 'address.special@example.com',
          phone: '+1234567890'
        });

      const userId = userResponse.body.user.id;

      // Create address with special characters
      const specialAddress = "123 Main St., Apt #2B, City's Borough, State (ZIP: 12345)";
      const addressResponse = await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: specialAddress });

      expect(addressResponse.status).toBe(201);
      expect(addressResponse.body.address.address).toBe(specialAddress);
    });

    test('Should handle long text fields within limits', async () => {
      const longName = 'a'.repeat(32); // Maximum length
      const longSurname = 'b'.repeat(32);
      const longPhone = 'c'.repeat(32);
      const longAddress = 'd'.repeat(255);

      // Create user with maximum length fields
      const userResponse = await testApp
        .post('/api/users/create')
        .send({
          id: uuidv4(),
          name: longName,
          surname: longSurname,
          email: 'long.fields@example.com',
          phone: longPhone
        });

      expect(userResponse.status).toBe(201);

      const userId = userResponse.body.user.id;

      // Create address with maximum length
      const addressResponse = await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: longAddress });

      expect(addressResponse.status).toBe(201);
      expect(addressResponse.body.address.address).toBe(longAddress);
    });
  });

  describe('Concurrent Operations', () => {
    test('Should handle concurrent user creation with different emails', async () => {
      const promises = [];

      for (let i = 0; i < 5; i++) {
        const promise = testApp
          .post('/api/users/create')
          .send({
            id: uuidv4(),
            name: `User${i}`,
            surname: 'Concurrent',
            email: `concurrent${i}@example.com`,
            phone: `+123456789${i}`
          });
        promises.push(promise);
      }

      const responses = await Promise.all(promises);

      // All should succeed
      responses.forEach(response => {
        expect(response.status).toBe(201);
      });

      // Verify all users were created
      const testPool = getTestPool();
      const result = await testPool.query('SELECT COUNT(*) FROM users WHERE surname = $1', ['Concurrent']);
      expect(result.rows[0].count).toBe('5');
    });
  });
});

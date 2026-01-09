const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { setupTestDatabase, cleanupTestDatabase, getTestPool } = require('./setup');

describe('Address Management Unit Tests', () => {
  let testApp;
  let userId;

  beforeAll(async () => {
    const testPool = getTestPool();
    setPool(testPool);
    testApp = request(app);
  });

  beforeEach(async () => {
    userId = uuidv4();
    const userData = {
      id: userId,
      name: 'Address',
      surname: 'Tester',
      email: 'address.tester@example.com',
      phone: '+1234567890'
    };

    await testApp
      .post('/api/users/create')
      .send(userData);
  });

  describe('Get User Addresses', () => {
    test('GET /api/users/:id/addresses should return empty array for user with no addresses', async () => {
      const response = await testApp.get(`/api/users/${userId}/addresses`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('addresses');
      expect(response.body.addresses).toEqual([]);
    });

    test('GET /api/users/:id/addresses should return addresses for user', async () => {
      await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: '123 Main St, City, State' });

      const response = await testApp.get(`/api/users/${userId}/addresses`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('addresses');
      expect(response.body.addresses).toHaveLength(1);
      expect(response.body.addresses[0].address).toBe('123 Main St, City, State');
    });

    test('GET /api/users/:id/addresses should return 404 for non-existent user', async () => {
      const nonExistentId = uuidv4();
      const response = await testApp.get(`/api/users/${nonExistentId}/addresses`);

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'User not found');
    });

    test('GET /api/users/:id/addresses should return 400 for invalid UUID', async () => {
      const response = await testApp.get('/api/users/invalid-uuid/addresses');

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid user ID format');
    });
  });

  describe('Create Address', () => {
    test('POST /api/users/:id/address/create should create new address', async () => {
      const addressData = { address: '456 Oak Ave, Town, State' };

      const response = await testApp
        .post(`/api/users/${userId}/address/create`)
        .send(addressData);

      expect(response.body).toHaveProperty('message', 'Address added successfully');
      expect(response.body).toHaveProperty('address');
      expect(response.body.address).toHaveProperty('id');
      expect(response.body.address.address).toBe(addressData.address);
    });

    test('POST /api/users/:id/address/create should fail when address is missing', async () => {
      const response = await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Address is required');
    });

    test('POST /api/users/:id/address/create should fail for non-existent user', async () => {
      const nonExistentId = uuidv4();
      const response = await testApp
        .post(`/api/users/${nonExistentId}/address/create`)
        .send({ address: '123 Test St' });

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'User not found');
    });

    test('POST /api/users/:id/address/create should fail when user has 5 addresses', async () => {
      for (let i = 1; i <= 5; i++) {
        await testApp
          .post(`/api/users/${userId}/address/create`)
          .send({ address: `${i} Test Street` });
      }

      const response = await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: '6 Test Street' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'User cannot have more than 5 addresses');
    });

    test('POST /api/users/:id/address/create should return 400 for invalid UUID', async () => {
      const response = await testApp
        .post('/api/users/invalid-uuid/address/create')
        .send({ address: '123 Test St' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid user ID format');
    });
  });

  describe('Update Address', () => {
    let addressId;

    beforeEach(async () => {
      const response = await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: 'Original Address' });

      addressId = response.body.address.id;
    });

    test('POST /api/users/:id/address/update should update existing address', async () => {
      const updateData = {
        addressId: addressId,
        address: 'Updated Address'
      };

      const response = await testApp
        .post(`/api/users/${userId}/address/update`)
        .send(updateData);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('message', 'Address updated successfully');
      expect(response.body.address.address).toBe('Updated Address');
    });

    test('POST /api/users/:id/address/update should fail when addressId is missing', async () => {
      const response = await testApp
        .post(`/api/users/${userId}/address/update`)
        .send({ address: 'Updated Address' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Address ID is required');
    });

    test('POST /api/users/:id/address/update should fail when address is missing', async () => {
      const response = await testApp
        .post(`/api/users/${userId}/address/update`)
        .send({ addressId: addressId });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Address is required');
    });

    test('POST /api/users/:id/address/update should fail for non-existent address', async () => {
      const nonExistentAddressId = uuidv4();
      const response = await testApp
        .post(`/api/users/${userId}/address/update`)
        .send({
          addressId: nonExistentAddressId,
          address: 'Updated Address'
        });

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'Address not found for this user');
    });

    test('POST /api/users/:id/address/update should fail for invalid address UUID', async () => {
      const response = await testApp
        .post(`/api/users/${userId}/address/update`)
        .send({
          addressId: 'invalid-uuid',
          address: 'Updated Address'
        });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid address ID format');
    });

    test('POST /api/users/:id/address/update should fail for invalid user UUID', async () => {
      const response = await testApp
        .post('/api/users/invalid-uuid/address/update')
        .send({
          addressId: addressId,
          address: 'Updated Address'
        });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid user ID format');
    });
  });

  describe('Delete Address', () => {
    let addressId;

    beforeEach(async () => {
      const response = await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: 'Address to Delete' });

      addressId = response.body.address.id;
    });

    test('POST /api/users/:id/address/delete should delete existing address', async () => {
      const response = await testApp
        .post(`/api/users/${userId}/address/delete`)
        .send({ addressId: addressId });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('message', 'Address deleted successfully');

      const getResponse = await testApp.get(`/api/users/${userId}/addresses`);
      expect(getResponse.body.addresses).toHaveLength(0);
    });

    test('POST /api/users/:id/address/delete should fail when addressId is missing', async () => {
      const response = await testApp
        .post(`/api/users/${userId}/address/delete`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Address ID is required');
    });

    test('POST /api/users/:id/address/delete should fail for non-existent address', async () => {
      const nonExistentAddressId = uuidv4();
      const response = await testApp
        .post(`/api/users/${userId}/address/delete`)
        .send({ addressId: nonExistentAddressId });

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'Address not found for this user');
    });

    test('POST /api/users/:id/address/delete should fail for invalid address UUID', async () => {
      const response = await testApp
        .post(`/api/users/${userId}/address/delete`)
        .send({ addressId: 'invalid-uuid' });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid address ID format');
    });

    test('POST /api/users/:id/address/delete should fail for invalid user UUID', async () => {
      const response = await testApp
        .post('/api/users/invalid-uuid/address/delete')
        .send({ addressId: addressId });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid user ID format');
    });
  });

  describe('Address Cascade Delete', () => {
    test('Deleting user should delete all associated addresses', async () => {

      await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: 'Address 1' });

      await testApp
        .post(`/api/users/${userId}/address/create`)
        .send({ address: 'Address 2' });

      let getResponse = await testApp.get(`/api/users/${userId}/addresses`);
      expect(getResponse.body.addresses).toHaveLength(2);
      await testApp.post(`/api/users/${userId}/delete`);

      getResponse = await testApp.get(`/api/users/${userId}/addresses`);
      expect(getResponse.status).toBe(404);
    });
  });
});

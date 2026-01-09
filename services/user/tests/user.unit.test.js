const request = require('supertest');
const { v4: uuidv4 } = require('uuid');
const { app, setPool } = require('../app');
const { setupTestDatabase, cleanupTestDatabase, getTestPool, testDbConfig } = require('./setup');

describe('User Management Unit Tests', () => {
  let testApp;

  beforeAll(async () => {
    const testPool = getTestPool();
    setPool(testPool);
    testApp = request(app);
  });

  describe('Health Check', () => {
    test('GET /health should return OK status', async () => {
      const response = await testApp.get('/health');
      
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('status', 'OK');
      expect(response.body).toHaveProperty('timestamp');
    });
  });

  describe('Create User', () => {
    test('POST /api/users/create should create a new user with valid data', async () => {
      const userData = {
        id: uuidv4(),
        name: 'John',
        surname: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1234567890'
      };

      const response = await testApp
        .post('/api/users/create')
        .send(userData);

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('message', 'User created successfully');
      expect(response.body).toHaveProperty('user');
      expect(response.body.user).toHaveProperty('id');
      expect(response.body.user.id).toBe(userData.id);
      expect(response.body.user.name).toBe(userData.name);
      expect(response.body.user.surname).toBe(userData.surname);
      expect(response.body.user.email).toBe(userData.email);
      expect(response.body.user.phone).toBe(userData.phone);
    });

    test('POST /api/users/create should handle users without optional fields', async () => {
      const userData = {
        id: uuidv4(),
        name: 'Jane',
        surname: 'Smith',
        email: 'jane.smith@example.com',
        phone: '+1987654321'
      };

      const response = await testApp
        .post('/api/users/create')
        .send(userData);

      expect(response.status).toBe(201);
      expect(response.body.user.image_url).toBe(userData.image_url);
    });

    test('POST /api/users/create should fail when required fields are missing', async () => {
      const testCases = [
        { surname: 'Doe', email: 'test@example.com', phone: '123' }, // missing id and name
        { id: uuidv4(), email: 'test@example.com', phone: '123' }, // missing name
        { id: uuidv4(), name: 'John', phone: '123' }, // missing surname
        { id: uuidv4(), name: 'John', surname: 'Doe', phone: '123' }, // missing email
        { id: uuidv4(), name: 'John', surname: 'Doe', email: 'test@example.com' }, // missing phone
        { name: 'John', surname: 'Doe', email: 'test@example.com', phone: '123' } // missing id
      ];

      for (const userData of testCases) {
        const response = await testApp
          .post('/api/users/create')
          .send(userData);

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty('error');
      }
    });

    test('POST /api/users/create should fail with invalid ID format', async () => {
      const userData = {
        id: 'invalid-id',
        name: 'John',
        surname: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1234567890'
      };

      const response = await testApp
        .post('/api/users/create')
        .send(userData);

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid ID format');
    });

    test('POST /api/users/create should fail with invalid email format', async () => {
      const userData = {
        id: uuidv4(),
        name: 'John',
        surname: 'Doe',
        email: 'invalid-email',
        phone: '+1234567890'
      };

      const response = await testApp
        .post('/api/users/create')
        .send(userData);

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid email format');
    });

    test('POST /api/users/create should fail when ID already exists', async () => {
      const userId = uuidv4();
      const userData1 = {
        id: userId,
        name: 'John',
        surname: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1234567890'
      };

      // Create first user
      await testApp
        .post('/api/users/create')
        .send(userData1);

      const userData2 = {
        id: userId, // Same ID
        name: 'Jane',
        surname: 'Smith',
        email: 'jane.smith@example.com',
        phone: '+1987654321'
      };

      // Try to create second user with same ID
      const response = await testApp
        .post('/api/users/create')
        .send(userData2);

      expect(response.status).toBe(409);
      expect(response.body).toHaveProperty('error', 'User with this ID already exists');
    });

    test('POST /api/users/create should fail when email already exists', async () => {
      const userData = {
        id: uuidv4(),
        name: 'John',
        surname: 'Doe',
        email: 'duplicate@example.com',
        phone: '+1234567890'
      };

      // Create first user
      await testApp
        .post('/api/users/create')
        .send(userData);

      // Try to create second user with same email but different ID
      const response = await testApp
        .post('/api/users/create')
        .send({ ...userData, id: uuidv4(), name: 'Jane' });

      expect(response.status).toBe(409);
      expect(response.body).toHaveProperty('error', 'Email already exists');
    });
  });

  describe('Get User by ID', () => {
    let userId;

    beforeEach(async () => {
      userId = uuidv4();
      const userData = {
        id: userId,
        name: 'Test',
        surname: 'User',
        email: 'test.user@example.com',
        phone: '+1234567890'
      };

      await testApp
        .post('/api/users/create')
        .send(userData);
    });

    test('GET /api/users/:id should return user with valid ID', async () => {
      const response = await testApp.get(`/api/users/${userId}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('user');
      expect(response.body.user.id).toBe(userId);
      expect(response.body.user.name).toBe('Test');
      expect(response.body.user.email).toBe('test.user@example.com');
    });

    test('GET /api/users/:id should return 404 for non-existent user', async () => {
      const nonExistentId = uuidv4();
      const response = await testApp.get(`/api/users/${nonExistentId}`);

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'User not found');
    });

    test('GET /api/users/:id should return 400 for invalid UUID format', async () => {
      const response = await testApp.get('/api/users/invalid-uuid');

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid user ID format');
    });
  });

  describe('Get User by Email', () => {
    let userEmail = 'test.email@example.com';

    beforeEach(async () => {
      const userData = {
        id: uuidv4(),
        name: 'Test',
        surname: 'Email',
        email: userEmail,
        phone: '+1234567890'
      };

      await testApp
        .post('/api/users/create')
        .send(userData);
    });

    test('GET /api/users/email/:email should return user with valid email', async () => {
      const response = await testApp.get(`/api/users/email/${userEmail}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('user');
      expect(response.body.user.email).toBe(userEmail);
      expect(response.body.user.name).toBe('Test');
    });

    test('GET /api/users/email/:email should return 404 for non-existent email', async () => {
      const response = await testApp.get('/api/users/email/nonexistent@example.com');

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'User not found');
    });

    test('GET /api/users/email/:email should return 400 for invalid email format', async () => {
      const response = await testApp.get('/api/users/email/invalid-email');

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid email format');
    });
  });

  describe('Update User', () => {
    let userId;

    beforeEach(async () => {
      userId = uuidv4();
      const userData = {
        id: userId,
        name: 'Original',
        surname: 'User',
        email: 'original@example.com',
        phone: '+1234567890'
      };

      await testApp
        .post('/api/users/create')
        .send(userData);
    });

    test('POST /api/users/:id/update should update user name', async () => {
      const updateData = { name: 'Updated' };

      const response = await testApp
        .post(`/api/users/${userId}/update`)
        .send(updateData);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('message', 'User updated successfully');
      expect(response.body.user.name).toBe('Updated');
      expect(response.body.user.surname).toBe('User'); // Should remain unchanged
    });

    test('POST /api/users/:id/update should update multiple fields', async () => {
      const updateData = {
        name: 'NewName',
        surname: 'NewSurname',
        phone: '+9876543210'
      };

      const response = await testApp
        .post(`/api/users/${userId}/update`)
        .send(updateData);

      expect(response.status).toBe(200);
      expect(response.body.user.name).toBe('NewName');
      expect(response.body.user.surname).toBe('NewSurname');
      expect(response.body.user.phone).toBe('+9876543210');
      expect(response.body.user.email).toBe('original@example.com'); // Should remain unchanged
    });

    test('POST /api/users/:id/update should fail when no fields provided', async () => {
      const response = await testApp
        .post(`/api/users/${userId}/update`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'At least one field (name, surname, email, phone, image_url) must be provided');
    });

    test('POST /api/users/:id/update should fail with invalid email format', async () => {
      const updateData = { email: 'invalid-email' };

      const response = await testApp
        .post(`/api/users/${userId}/update`)
        .send(updateData);

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid email format');
    });

    test('POST /api/users/:id/update should fail when email already exists', async () => {
      // Create another user
      await testApp
        .post('/api/users/create')
        .send({
          id: uuidv4(),
          name: 'Other',
          surname: 'User',
          email: 'other@example.com',
          phone: '+1111111111'
        });

      // Try to update first user with existing email
      const response = await testApp
        .post(`/api/users/${userId}/update`)
        .send({ email: 'other@example.com' });

      expect(response.status).toBe(409);
      expect(response.body).toHaveProperty('error', 'Email already exists');
    });

    test('POST /api/users/:id/update should return 404 for non-existent user', async () => {
      const nonExistentId = uuidv4();
      const response = await testApp
        .post(`/api/users/${nonExistentId}/update`)
        .send({ name: 'Test' });

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'User not found');
    });
  });

  describe('Delete User', () => {
    let userId;

    beforeEach(async () => {
      userId = uuidv4();
      const userData = {
        id: userId,
        name: 'Delete',
        surname: 'Me',
        email: 'delete.me@example.com',
        phone: '+1234567890'
      };

      await testApp
        .post('/api/users/create')
        .send(userData);
    });

    test('POST /api/users/:id/delete should delete existing user', async () => {
      const response = await testApp
        .post(`/api/users/${userId}/delete`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('message', 'User deleted successfully');

      // Verify user is deleted
      const getResponse = await testApp.get(`/api/users/${userId}`);
      expect(getResponse.status).toBe(404);
    });

    test('POST /api/users/:id/delete should return 404 for non-existent user', async () => {
      const nonExistentId = uuidv4();
      const response = await testApp
        .post(`/api/users/${nonExistentId}/delete`);

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'User not found');
    });

    test('POST /api/users/:id/delete should return 400 for invalid UUID', async () => {
      const response = await testApp
        .post('/api/users/invalid-uuid/delete');

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Invalid user ID format');
    });
  });
});

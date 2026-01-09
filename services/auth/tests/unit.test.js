const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { authenticateToken } = require('../app');

describe('Auth Microservice - Core Unit Tests', () => {
  const JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

  describe('Password Hashing', () => {
    it('should hash passwords correctly', async () => {
      const password = 'testpassword123';
      const hashedPassword = await bcrypt.hash(password, 10);
      
      expect(hashedPassword).not.toBe(password);
      expect(hashedPassword.length).toBeGreaterThan(50);
      
      const isValid = await bcrypt.compare(password, hashedPassword);
      expect(isValid).toBe(true);
      
      const isInvalid = await bcrypt.compare('wrongpassword', hashedPassword);
      expect(isInvalid).toBe(false);
    });
  });

  describe('JWT Token Generation and Verification', () => {
    it('should generate valid JWT tokens', () => {
      const payload = { id: 1, email: 'test@example.com' };
      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
      
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3); 
      
      const decoded = jwt.verify(token, JWT_SECRET);
      expect(decoded.id).toBe(payload.id);
      expect(decoded.email).toBe(payload.email);
      expect(decoded).toHaveProperty('iat');
      expect(decoded).toHaveProperty('exp'); 
    });

    it('should reject invalid JWT tokens', () => {
      expect(() => {
        jwt.verify('invalid.token.here', JWT_SECRET);
      }).toThrow();
    });

    it('should reject tokens with wrong secret', () => {
      const payload = { id: 1, email: 'test@example.com' };
      const token = jwt.sign(payload, 'wrong-secret', { expiresIn: '1h' });
      
      expect(() => {
        jwt.verify(token, JWT_SECRET);
      }).toThrow();
    });

    it('should reject expired tokens', () => {
      const payload = { id: 1, email: 'test@example.com' };
      const expiredToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '-1h' });
      
      expect(() => {
        jwt.verify(expiredToken, JWT_SECRET);
      }).toThrow();
    });
  });

  describe('JWT Middleware Unit Tests', () => {
    let req, res, next;

    beforeEach(() => {
      req = { headers: {} };
      res = {
        sendStatus: jest.fn(() => res),
        status: jest.fn(() => res),
        json: jest.fn(() => res)
      };
      next = jest.fn();
    });

    it('should authenticate valid token', () => {
      const payload = { id: 1, email: 'test@example.com' };
      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
      req.headers.authorization = `Bearer ${token}`;

      authenticateToken(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.user).toEqual(expect.objectContaining(payload));
      expect(res.sendStatus).not.toHaveBeenCalled();
    });

    it('should reject missing authorization header', () => {
      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('should reject invalid token format', () => {
      req.headers.authorization = 'InvalidFormat';

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('should reject invalid token', () => {
      req.headers.authorization = 'Bearer invalidtoken';

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('Input Validation Logic', () => {
    const validateCredentials = (email, password) => {
      if (!email || !password) {
        return { valid: false, error: 'Email and password are required' };
      }
      if (typeof email !== 'string' || typeof password !== 'string') {
        return { valid: false, error: 'Email and password must be strings' };
      }
      if (email.trim() === '' || password.trim() === '') {
        return { valid: false, error: 'Email and password are required' };
      }
      return { valid: true };
    };

    it('should validate required fields', () => {
      expect(validateCredentials(null, 'password')).toEqual({
        valid: false,
        error: 'Email and password are required'
      });
      
      expect(validateCredentials('test@example.com', null)).toEqual({
        valid: false,
        error: 'Email and password are required'
      });
      
      expect(validateCredentials(undefined, 'password')).toEqual({
        valid: false,
        error: 'Email and password are required'
      });
    });

    it('should validate string types', () => {
      expect(validateCredentials(123, 'password')).toEqual({
        valid: false,
        error: 'Email and password must be strings'
      });
      
      expect(validateCredentials('test@example.com', 123)).toEqual({
        valid: false,
        error: 'Email and password must be strings'
      });
    });

    it('should validate non-empty strings', () => {
      expect(validateCredentials('', 'password')).toEqual({
        valid: false,
        error: 'Email and password are required'
      });
      
      expect(validateCredentials('test@example.com', '')).toEqual({
        valid: false,
        error: 'Email and password are required'
      });
      
      expect(validateCredentials('   ', 'password')).toEqual({
        valid: false,
        error: 'Email and password are required'
      });
    });

    it('should pass valid credentials', () => {
      expect(validateCredentials('test@example.com', 'testpassword')).toEqual({
        valid: true
      });
    });
  });

  describe('Error Code Mapping', () => {
    const mapPostgresError = (errorCode) => {
      switch (errorCode) {
        case '23505':
          return { status: 401, message: 'Email already exists' };
        case '22001':
          return { status: 401, message: 'Email or password is too long' };
        default:
          return { status: 500, message: 'An internal server error occurred' };
      }
    };

    it('should map duplicate key error', () => {
      const result = mapPostgresError('23505');
      expect(result).toEqual({
        status: 401,
        message: 'Email already exists'
      });
    });

    it('should map data too long error', () => {
      const result = mapPostgresError('22001');
      expect(result).toEqual({
        status: 401,
        message: 'Email or password is too long'
      });
    });

    it('should map unknown errors to 500', () => {
      const result = mapPostgresError('99999');
      expect(result).toEqual({
        status: 500,
        message: 'An internal server error occurred'
      });
    });
  });
});

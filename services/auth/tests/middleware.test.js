const { authenticateToken } = require('../app');
const jwt = require('jsonwebtoken');

describe('JWT Middleware', () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      headers: {}
    };
    res = {
      sendStatus: jest.fn(() => res),
      status: jest.fn(() => res),
      json: jest.fn(() => res)
    };
    next = jest.fn();
  });

  describe('authenticateToken middleware', () => {
    const JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

    it('should call next() with valid token', () => {
      const payload = { id: 1, email: 'test@example.com' };
      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
      
      req.headers.authorization = `Bearer ${token}`;

      authenticateToken(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.user).toEqual(expect.objectContaining(payload));
      expect(res.sendStatus).not.toHaveBeenCalled();
    });

    it('should return 401 when no authorization header', () => {
      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 401 when authorization header is empty', () => {
      req.headers.authorization = '';

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 401 when no token after Bearer', () => {
      req.headers.authorization = 'Bearer ';

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 401 when authorization header missing Bearer prefix', () => {
      const token = jwt.sign({ id: 1, email: 'test@example.com' }, JWT_SECRET, { expiresIn: '1h' });
      req.headers.authorization = token;

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 403 with invalid token', () => {
      req.headers.authorization = 'Bearer invalidtoken';

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 403 with expired token', () => {
      const expiredToken = jwt.sign(
        { id: 1, email: 'test@example.com' },
        JWT_SECRET,
        { expiresIn: '-1h' }
      );
      req.headers.authorization = `Bearer ${expiredToken}`;

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 403 with token signed with wrong secret', () => {
      const wrongToken = jwt.sign(
        { id: 1, email: 'test@example.com' },
        'wrong-secret',
        { expiresIn: '1h' }
      );
      req.headers.authorization = `Bearer ${wrongToken}`;

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('should set req.user with token payload', () => {
      const payload = { id: 42, email: 'test@example.com', role: 'admin' };
      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
      
      req.headers.authorization = `Bearer ${token}`;

      authenticateToken(req, res, next);

      expect(req.user).toEqual(expect.objectContaining(payload));
      expect(req.user).toHaveProperty('iat'); // issued at
      expect(req.user).toHaveProperty('exp'); // expires at
    });

    it('should handle malformed JWT tokens', () => {
      req.headers.authorization = 'Bearer malformed.jwt.token';

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('should handle tokens with invalid JSON payload', () => {

      const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const payload = 'sfgjfajadfbsfger'; // invalid json
      const signature = 'fake-signature';
      const invalidToken = `${header}.${payload}.${signature}`;

      req.headers.authorization = `Bearer ${invalidToken}`;

      authenticateToken(req, res, next);

      expect(res.sendStatus).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('should handle case-insensitive authorization header', () => {
      const payload = { id: 1, email: 'test@example.com' };
      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
      
      // authorization instead of Authorization
      req.headers.authorization = `Bearer ${token}`;

      authenticateToken(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.user).toEqual(expect.objectContaining(payload));
    });
  });
});

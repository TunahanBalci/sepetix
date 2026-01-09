const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const AuthKafkaService = require('./kafka-service');

const app = express();

// Initialize Kafka service
let authKafkaService;
try {
  authKafkaService = new AuthKafkaService();
  authKafkaService.initialize().catch(error => {
    console.error('Failed to initialize Kafka service:', error);
    // Continue without Kafka if it fails
  });
} catch (error) {
  console.error('Failed to create Kafka service:', error);
}

// Simple cookie parser middleware (to avoid adding another dependency)
const parseCookies = (req, res, next) => {
  const cookies = {};
  const cookieHeader = req.headers.cookie;
  
  if (cookieHeader) {
    cookieHeader.split(';').forEach(cookie => {
      const [name, value] = cookie.trim().split('=');
      cookies[name] = decodeURIComponent(value);
    });
  }
  
  req.cookies = cookies;
  next();
};

app.use(parseCookies);

// Enable CORS for development
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', 'http://localhost:3000');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  res.header('Access-Control-Allow-Credentials', 'true'); 
  
  if (req.method === 'OPTIONS') {
    res.sendStatus(200);
  } else {
    next();
  }
});

app.use(express.json());

// pool for testing
const createPool = (config) => {
  return new Pool(config || {
    user: process.env.PG_USER,
    host: process.env.PG_HOST,
    database: process.env.PG_DATABASE,
    password: process.env.PG_PASSWORD,
    port: process.env.PG_PORT,
  });
};

const pool = createPool();
const JWT_SECRET = process.env.JWT_SECRET || '50nuMFdCCMiaGfh9DEuXonobRueN6UqV2zGpJNtDqbLYDU8Gfw9WgCDn27aJH8owMEnQKg1zT1vXCC8bLuokkVq6r0TmBc56fnUn';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '15m'; // Short-lived access token (15 minutes)
const REFRESH_TOKEN_EXPIRES_IN = process.env.REFRESH_TOKEN_EXPIRES_IN || '7d';

// Helper function to generate JWT token
const generateToken = (user) => {
  const payload = {
    sub: user.id.toString(), // subject (user ID)
    email: user.email,
    pol: '',
    iat: Math.floor(Date.now() / 1000), // issued at
  };

  const token = jwt.sign(payload, JWT_SECRET, { 
    expiresIn: JWT_EXPIRES_IN,
    algorithm: 'HS256'
  });

  return token;
};

// Helper function to generate refresh token
const generateRefreshToken = (user) => {
  const payload = {
    sub: user.id.toString(),
    type: 'refresh',
    iat: Math.floor(Date.now() / 1000),
  };

  return jwt.sign(payload, JWT_SECRET, { 
    expiresIn: REFRESH_TOKEN_EXPIRES_IN,
    algorithm: 'HS256'
  });
};

// Helper function to get token expiration time in seconds
const getTokenExpirationTime = () => {
  const expiresIn = JWT_EXPIRES_IN;
  if (expiresIn.endsWith('h')) {
    return parseInt(expiresIn) * 3600;
  } else if (expiresIn.endsWith('m')) {
    return parseInt(expiresIn) * 60;
  } else if (expiresIn.endsWith('d')) {
    return parseInt(expiresIn) * 24 * 3600;
  }
  return parseInt(expiresIn); // assume seconds if no unit
};

// login endpoint
app.post('/login', async (req, res) => {
  const { email, password } = req.body;
  
  if (!email || !password) {
    return res.status(400).json({ 
      error: 'Validation Error',
      message: 'Email and password are required' 
    });
  }
  
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    
    if (!user) {
      // Publish failed login event for security monitoring
      if (authKafkaService) {
        authKafkaService.publishFailedLogin(email, {
          reason: 'user_not_found',
          ipAddress: req.ip || req.connection.remoteAddress,
          userAgent: req.get('User-Agent')
        }).catch(error => {
          console.error('Failed to publish failed login event:', error);
        });
      }

      return res.status(401).json({ 
        error: 'Authentication Failed',
        message: 'Invalid email or password' 
      });
    }
    
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      // Publish failed login event for security monitoring
      if (authKafkaService) {
        authKafkaService.publishFailedLogin(email, {
          reason: 'invalid_password',
          ipAddress: req.ip || req.connection.remoteAddress,
          userAgent: req.get('User-Agent')
        }).catch(error => {
          console.error('Failed to publish failed login event:', error);
        });
      }

      return res.status(401).json({ 
        error: 'Authentication Failed',
        message: 'Invalid email or password' 
      });
    }

    // Generate JWT tokens
    const token = generateToken(user);
    const refreshToken = generateRefreshToken(user);
    
    // Store refresh token in database (optional, for better security)
    await pool.query(
      'UPDATE users SET refresh_token = $1, last_login = NOW() WHERE id = $2',
      [refreshToken, user.id]
    );

    // Set refresh token as HttpOnly cookie
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production', // Use HTTPS in production
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      path: '/'
    });

    // Publish login event to Kafka
    if (authKafkaService) {
      authKafkaService.publishUserLogin(user.id, {
        email: user.email,
        ipAddress: req.ip || req.connection.remoteAddress,
        userAgent: req.get('User-Agent'),
        sessionId: refreshToken.substring(0, 20) // Use part of refresh token as session ID
      }).catch(error => {
        console.error('Failed to publish login event:', error);
      });
    }

    // Return auth data with access token and refresh token
    res.json({ 
      token,
      refreshToken,
      expiresIn: getTokenExpirationTime(),
      userId: user.id, // Frontend should use this to fetch user profile from user service
      email: user.email
    });
  } catch (err) {
    // Publish failed login event for security monitoring
    if (authKafkaService && email) {
      authKafkaService.publishFailedLogin(email, {
        reason: 'internal_error',
        ipAddress: req.ip || req.connection.remoteAddress,
        userAgent: req.get('User-Agent')
      }).catch(error => {
        console.error('Failed to publish failed login event:', error);
      });
    }

    console.error('LOGIN ERROR:', err.message);
    res.status(500).json({ 
      error: 'Internal Server Error',
      message: 'An internal server error occurred' 
    });
  }
});

// register endpoint
app.post('/register', async (req, res) => {
  const { email, password, name, surname, phone } = req.body;
  
  // Auth service ONLY handles email and password - nothing else
  if (!email || !password) {
    return res.status(400).json({ 
      error: 'Validation Error',
      message: 'Email and password are required' 
    });
  }

  if (password.length < 6) {
    return res.status(400).json({ 
      error: 'Validation Error',
      message: 'Password must be at least 6 characters long' 
    });
  }

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ 
      error: 'Validation Error',
      message: 'Invalid email format' 
    });
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  
  try {
    // Auth service only stores email and password for authentication
    const newUserResult = await pool.query(
      'INSERT INTO users (email, password) VALUES ($1, $2) RETURNING *',
      [email, hashedPassword]
    );
    const newUser = newUserResult.rows[0];

    // Generate JWT tokens
    const token = generateToken(newUser);
    const refreshToken = generateRefreshToken(newUser);
    
    // Store refresh token in database
    await pool.query(
      'UPDATE users SET refresh_token = $1 WHERE id = $2',
      [refreshToken, newUser.id]
    );

    // Set refresh token as HttpOnly cookie
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production', // Use HTTPS in production
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      path: '/'
    });

    // Publish authentication successful event to Kafka
    // User service will create the profile when it receives this event
    if (authKafkaService) {
      authKafkaService.publishUserRegistered(newUser.id, {
        userId: newUser.id,
        email: newUser.email,
        // Pass through profile fields for user-service to consume via Kafka
        name: typeof name === 'string' ? name : undefined,
        surname: typeof surname === 'string' ? surname : undefined,
        phone: typeof phone === 'string' ? phone : undefined,
        created_at: new Date().toISOString(),
        ipAddress: req.ip || req.connection.remoteAddress,
        userAgent: req.get('User-Agent')
      }).catch(error => {
        console.error('Failed to publish user registered event:', error);
      });
    }

    // Return auth data with access token and refresh token
    res.status(201).json({ 
      token,
      refreshToken,
      expiresIn: getTokenExpirationTime(),
      userId: newUser.id,
      email: newUser.email,
      message: 'Authentication created successfully.'
    });
  } catch (err) {
    if (err.code === '23505') { // unique violation
      return res.status(409).json({ 
        error: 'Email Already Exists',
        message: 'An account with this email address already exists' 
      });
    }
    console.error('REGISTER ERROR:', err.message);
    res.status(500).json({ 
      error: 'Internal Server Error',
      message: 'An internal server error occurred' 
    });
  }
});

// refresh token endpoint
app.post('/refresh', async (req, res) => {
  // Get refresh token from HttpOnly cookie or request body (for testing)
  const refreshToken = req.cookies.refreshToken || req.body.refreshToken;
  
  if (!refreshToken) {
    return res.status(400).json({ 
      error: 'Validation Error',
      message: 'Refresh token not found' 
    });
  }
  
  try {
    // Verify the refresh token
    const decoded = jwt.verify(refreshToken, JWT_SECRET);
    
    if (decoded.type !== 'refresh') {
      return res.status(401).json({ 
        error: 'Invalid Token',
        message: 'Invalid refresh token' 
      });
    }
    
    // Get user from database
    const result = await pool.query('SELECT * FROM users WHERE id = $1 AND refresh_token = $2', [decoded.sub, refreshToken]);
    const user = result.rows[0];
    
    if (!user) {
      return res.status(401).json({ 
        error: 'Invalid Token',
        message: 'Refresh token not found or expired' 
      });
    }
    
    // Generate new tokens
    const newToken = generateToken(user);
    const newRefreshToken = generateRefreshToken(user);
    
    // Update refresh token in database
    await pool.query(
      'UPDATE users SET refresh_token = $1 WHERE id = $2',
      [newRefreshToken, user.id]
    );

    // Set new refresh token as HttpOnly cookie
    res.cookie('refreshToken', newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production', // Use HTTPS in production
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      path: '/'
    });

    // Publish token refresh event to Kafka
    if (authKafkaService) {
      authKafkaService.publishTokenRefreshed(user.id, {
        sessionId: newRefreshToken.substring(0, 20),
        ipAddress: req.ip || req.connection.remoteAddress,
        userAgent: req.get('User-Agent')
      }).catch(error => {
        console.error('Failed to publish token refresh event:', error);
      });
    }

    // Return auth data with new access token and refresh token
    res.json({ 
      token: newToken,
      refreshToken: newRefreshToken,
      expiresIn: getTokenExpirationTime(),
      userId: user.id, // Frontend should use this to fetch user profile from user service
      email: user.email
    });
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        error: 'Invalid Token',
        message: 'Invalid or expired refresh token' 
      });
    }
    console.error('REFRESH ERROR:', err.message);
    res.status(500).json({ 
      error: 'Internal Server Error',
      message: 'An internal server error occurred' 
    });
  }
});

// logout endpoint
app.post('/logout', async (req, res) => {
  try {
    // Get refresh token from cookie to invalidate it in database
    const refreshToken = req.cookies.refreshToken;
    
    if (refreshToken) {
      try {
        const decoded = jwt.verify(refreshToken, JWT_SECRET);
        // Clear refresh token from database
        await pool.query(
          'UPDATE users SET refresh_token = NULL WHERE id = $1',
          [decoded.sub]
        );

        // Publish logout event to Kafka
        if (authKafkaService) {
          authKafkaService.publishUserLogout(decoded.sub, {
            sessionId: refreshToken.substring(0, 20),
            reason: 'user_initiated',
            ipAddress: req.ip || req.connection.remoteAddress,
            userAgent: req.get('User-Agent')
          }).catch(error => {
            console.error('Failed to publish logout event:', error);
          });
        }
      } catch (err) {
        console.log('Token validation failed during logout:', err.message);
      }
    }
    
    // Clear the HttpOnly cookie
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/'
    });
    
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    console.error('LOGOUT ERROR:', err.message);
    res.status(500).json({ 
      error: 'Internal Server Error',
      message: 'An internal server error occurred' 
    });
  }
});

// forgot password endpoint
app.post('/forgot-password', async (req, res) => {
  const { email } = req.body;
  
  if (!email) {
    return res.status(400).json({ 
      error: 'Validation Error',
      message: 'Email is required' 
    });
  }
  
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    
    if (!user) {
      return res.status(404).json({ 
        error: 'User Not Found',
        message: 'No account found with this email address' 
      });
    }
    
    // Generate password reset token (expires in 1 hour)
    const resetToken = jwt.sign(
      { sub: user.id.toString(), type: 'password_reset' },
      JWT_SECRET,
      { expiresIn: '1h', algorithm: 'HS256' }
    );
    
    // Store reset token in database
    await pool.query(
      'UPDATE users SET password_reset_token = $1, password_reset_expires = NOW() + INTERVAL \'1 hour\' WHERE id = $2',
      [resetToken, user.id]
    );
    
    // In a real application, you would send an email here
    // For now, we'll just return a success message
    console.log(`Password reset token for ${email}: ${resetToken}`);

    // Publish password reset request event to Kafka
    if (authKafkaService) {
      authKafkaService.publishPasswordReset(user.id, {
        email: user.email,
        ipAddress: req.ip || req.connection.remoteAddress,
        userAgent: req.get('User-Agent')
      }).catch(error => {
        console.error('Failed to publish password reset event:', error);
      });
    }
    
    res.json({ 
      message: 'Password reset email sent' 
    });
  } catch (err) {
    console.error('FORGOT PASSWORD ERROR:', err.message);
    res.status(500).json({ 
      error: 'Internal Server Error',
      message: 'An internal server error occurred' 
    });
  }
});

// reset password endpoint
app.post('/reset-password', async (req, res) => {
  const { token, newPassword } = req.body;
  
  if (!token || !newPassword) {
    return res.status(400).json({ 
      error: 'Validation Error',
      message: 'Token and new password are required' 
    });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ 
      error: 'Validation Error',
      message: 'Password must be at least 6 characters long' 
    });
  }
  
  try {
    // Verify the reset token
    const decoded = jwt.verify(token, JWT_SECRET);
    
    if (decoded.type !== 'password_reset') {
      return res.status(401).json({ 
        error: 'Invalid Token',
        message: 'Invalid password reset token' 
      });
    }
    
    // Check if token exists in database and hasn't expired
    const result = await pool.query(
      'SELECT * FROM users WHERE id = $1 AND password_reset_token = $2 AND password_reset_expires > NOW()',
      [decoded.sub, token]
    );
    const user = result.rows[0];
    
    if (!user) {
      return res.status(401).json({ 
        error: 'Invalid Token',
        message: 'Password reset token not found or expired' 
      });
    }
    
    // Hash new password and update user
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await pool.query(
      'UPDATE users SET password = $1, password_reset_token = NULL, password_reset_expires = NULL WHERE id = $2',
      [hashedPassword, user.id]
    );

    // Publish password changed event to Kafka
    if (authKafkaService) {
      authKafkaService.publishPasswordChanged(user.id, {
        method: 'reset_token',
        ipAddress: req.ip || req.connection.remoteAddress,
        userAgent: req.get('User-Agent')
      }).catch(error => {
        console.error('Failed to publish password changed event:', error);
      });
    }
    
    res.json({ 
      message: 'Password reset successful' 
    });
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        error: 'Invalid Token',
        message: 'Invalid or expired password reset token' 
      });
    }
    console.error('RESET PASSWORD ERROR:', err.message);
    res.status(500).json({ 
      error: 'Internal Server Error',
      message: 'An internal server error occurred' 
    });
  }
});

// change password endpoint (requires auth)
app.post('/change-password', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication Required', message: 'Missing access token' });
    }

    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Validation Error', message: 'Current and new passwords are required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Validation Error', message: 'New password must be at least 6 characters long' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: 'Invalid Token', message: 'Invalid or expired access token' });
    }

    const userId = decoded.sub;
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
    const user = result.rows[0];
    if (!user) {
      return res.status(404).json({ error: 'User Not Found', message: 'User does not exist' });
    }

    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) {
      return res.status(401).json({ error: 'Authentication Failed', message: 'Current password is incorrect' });
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    // rotate refresh token on password change
    const newRefreshToken = generateRefreshToken(user);
    await pool.query('UPDATE users SET password = $1, refresh_token = $2 WHERE id = $3', [hashed, newRefreshToken, userId]);

    // set new refresh token cookie
    res.cookie('refreshToken', newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/'
    });

    // issue new access token
    const updatedUser = { ...user, password: undefined };
    const newToken = generateToken({ id: userId, email: user.email });

    // Do not call Kafka here to avoid runtime issues with incomplete client wiring
    return res.json({
      token: newToken,
      refreshToken: newRefreshToken,
      expiresIn: getTokenExpirationTime(),
      userId: userId,
      email: user.email,
      message: 'Password changed successfully'
    });
  } catch (err) {
    console.error('CHANGE PASSWORD ERROR:', err.message);
    return res.status(500).json({ error: 'Internal Server Error', message: 'An internal server error occurred' });
  }
});

// change email endpoint (requires auth)
app.post('/change-email', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication Required', message: 'Missing access token' });
    }

    const { currentPassword, newEmail } = req.body || {};
    if (!currentPassword || !newEmail) {
      return res.status(400).json({ error: 'Validation Error', message: 'Current password and new email are required' });
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(newEmail)) {
      return res.status(400).json({ error: 'Validation Error', message: 'Invalid email format' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: 'Invalid Token', message: 'Invalid or expired access token' });
    }

    const userId = decoded.sub;
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
    const user = result.rows[0];
    if (!user) {
      return res.status(404).json({ error: 'User Not Found', message: 'User does not exist' });
    }

    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) {
      return res.status(401).json({ error: 'Authentication Failed', message: 'Current password is incorrect' });
    }

    // check unique email
    try {
      // rotate refresh token on email change as well
      const newRefreshToken = generateRefreshToken(user);
      const updateRes = await pool.query('UPDATE users SET email = $1, refresh_token = $2 WHERE id = $3 RETURNING *', [newEmail, newRefreshToken, userId]);
      const updated = updateRes.rows[0];

      // set new refresh token cookie
      res.cookie('refreshToken', newRefreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: '/'
      });

      // issue new access token with updated email claim
      const newToken = generateToken({ id: userId, email: updated.email });

      return res.json({
        token: newToken,
        refreshToken: newRefreshToken,
        expiresIn: getTokenExpirationTime(),
        userId: userId,
        email: updated.email,
        message: 'Email changed successfully'
      });
    } catch (e) {
      if (e.code === '23505') {
        return res.status(409).json({ error: 'Email Already Exists', message: 'An account with this email address already exists' });
      }
      throw e;
    }
  } catch (err) {
    console.error('CHANGE EMAIL ERROR:', err.message);
    return res.status(500).json({ error: 'Internal Server Error', message: 'An internal server error occurred' });
  }
});

// health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

// Graceful shutdown handling
const gracefulShutdown = async (signal) => {
  console.log(`Received ${signal}, shutting down gracefully...`);
  
  try {
    if (authKafkaService) {
      console.log('Disconnecting from Kafka...');
      await authKafkaService.disconnect();
    }
    
    if (pool) {
      console.log('Closing database pool...');
      await pool.end();
    }
    
    console.log('Graceful shutdown completed');
    process.exit(0);
  } catch (error) {
    console.error('Error during graceful shutdown:', error);
    process.exit(1);
  }
};

// Handle termination signals
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = { app, pool, createPool, authKafkaService };

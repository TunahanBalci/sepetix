// Request logging middleware for debugging
const requestLogger = (req, res, next) => {
  const timestamp = new Date().toISOString();
  const method = req.method;
  const url = req.url;
  const userAgent = req.get('User-Agent') || 'Unknown';
  
  console.log('\n' + '='.repeat(80));
  console.log(`[${timestamp}] ${method} ${url}`);
  console.log('='.repeat(80));
  
  // Log all headers
  console.log('📥 REQUEST HEADERS:');
  Object.keys(req.headers).forEach(key => {
    const value = key.toLowerCase() === 'authorization' 
      ? `${req.headers[key].substring(0, 20)}...` 
      : req.headers[key];
    console.log(`  ${key}: ${value}`);
  });
  
  // Log query parameters
  if (Object.keys(req.query).length > 0) {
    console.log('🔍 QUERY PARAMETERS:');
    console.log('  ', JSON.stringify(req.query, null, 2));
  }
  
  // Log request body (but truncate large payloads)
  if (req.body && Object.keys(req.body).length > 0) {
    console.log('📦 REQUEST BODY:');
    const bodyStr = JSON.stringify(req.body, null, 2);
    if (bodyStr.length > 1000) {
      console.log('  ', bodyStr.substring(0, 1000) + '... [TRUNCATED]');
    } else {
      console.log('  ', bodyStr);
    }
  }
  
  // Log JWT-related headers specifically
  const jwtHeaders = ['x-store-id', 'x-user-uuid', 'authorization'];
  const jwtInfo = {};
  jwtHeaders.forEach(header => {
    const value = req.headers[header] || req.headers[header.toUpperCase()];
    if (value) {
      jwtInfo[header] = header === 'authorization' 
        ? `${value.substring(0, 20)}...` 
        : value;
    }
  });
  
  if (Object.keys(jwtInfo).length > 0) {
    console.log('🔐 JWT-RELATED HEADERS:');
    console.log('  ', JSON.stringify(jwtInfo, null, 2));
  }
  
  // Intercept response to log it
  const originalSend = res.send;
  res.send = function(data) {
    console.log('📤 RESPONSE STATUS:', res.statusCode);
    console.log('📤 RESPONSE HEADERS:');
    Object.keys(res.getHeaders()).forEach(key => {
      console.log(`  ${key}: ${res.getHeaders()[key]}`);
    });
    
    if (data) {
      console.log('📤 RESPONSE BODY:');
      const responseStr = typeof data === 'string' ? data : JSON.stringify(data);
      if (responseStr.length > 500) {
        console.log('  ', responseStr.substring(0, 500) + '... [TRUNCATED]');
      } else {
        console.log('  ', responseStr);
      }
    }
    console.log('='.repeat(80) + '\n');
    
    originalSend.call(this, data);
  };
  
  next();
};

module.exports = requestLogger;

import { cartAPI, savedAPI, getAccessToken, authAPI } from './services/api';
import { useAuth } from './context/AuthContext';

// Test function to debug authentication and API calls
const testAuthentication = async () => {
  console.log('=== Authentication Test ===');
  
  // Check if we have a token
  const token = getAccessToken();
  console.log('Current token:', token ? 'Token exists' : 'No token');
  
  if (token) {
    try {
      // Try to decode the token
      const payload = JSON.parse(atob(token.split('.')[1]));
      console.log('Token payload:', payload);
      console.log('User ID from token:', payload.sub);
      console.log('Token expiration:', new Date(payload.exp * 1000));
      console.log('Current time:', new Date());
      console.log('Token expired?', Date.now() > (payload.exp * 1000));
      
      // Check if user is authenticated according to API
      console.log('API authentication check:', authAPI.isAuthenticated());
      
      // Test a simple authenticated call first
      try {
        console.log('Testing user info call...');
        const userInfo = authAPI.getCurrentUserFromToken();
        console.log('User info from token:', userInfo);
      } catch (userError) {
        console.error('User info error:', userError);
      }
      
      // Test cart API call
      console.log('Testing cart API...');
      try {
        const cartResponse = await cartAPI.getCart(payload.sub);
        console.log('Cart API success:', cartResponse);
      } catch (cartError) {
        console.error('Cart API error:', cartError);
        console.error('Cart API response:', cartError.response?.data);
        console.error('Cart API status:', cartError.response?.status);
        console.error('Cart API headers:', cartError.response?.headers);
      }
      
      // Test saved API call
      console.log('Testing saved API...');
      try {
        const savedResponse = await savedAPI.getSavedItems(payload.sub);
        console.log('Saved API success:', savedResponse);
      } catch (savedError) {
        console.error('Saved API error:', savedError);
        console.error('Saved API response:', savedError.response?.data);
        console.error('Saved API status:', savedError.response?.status);
        console.error('Saved API headers:', savedError.response?.headers);
      }
      
      // Test adding an item to saved (requires valid item ID)
      console.log('Testing add to saved API...');
      try {
        // Using a dummy UUID for testing - this will likely fail but show us the error
        const dummyItemId = '12345678-1234-5678-9012-123456789012';
        const addSavedResponse = await savedAPI.addToSaved(payload.sub, dummyItemId);
        console.log('Add to saved API success:', addSavedResponse);
      } catch (addSavedError) {
        console.error('Add to saved API error:', addSavedError);
        console.error('Add to saved response:', addSavedError.response?.data);
        console.error('Add to saved status:', addSavedError.response?.status);
      }
      
    } catch (error) {
      console.error('Error decoding token:', error);
    }
  } else {
    console.log('No token found. User needs to log in first.');
    console.log('Navigate to /login page to authenticate.');
  }
};

// Export for console testing
window.testAuth = testAuthentication;

console.log('Authentication test function loaded. Run window.testAuth() in browser console to test.');

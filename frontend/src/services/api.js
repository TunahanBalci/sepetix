import axios from 'axios';

// In-memory token storage (more secure against XSS)
let accessToken = null;
let tokenExpirationTime = null;
let isRefreshing = false;
let refreshPromise = null;
let refreshTimer = null;

// Token management functions
export const setAccessToken = (token, expiresIn) => {
  console.log('Setting access token, expiresIn:', expiresIn);
  accessToken = token;
  // Set expiration time with a 2-minute buffer for safety (refresh before expiry)
  tokenExpirationTime = Date.now() + (expiresIn * 1000) - 120000; // 2 minutes buffer
  
  // Schedule automatic refresh
  scheduleTokenRefresh(expiresIn);
};

export const getAccessToken = () => accessToken;

export const clearAccessToken = () => {
  accessToken = null;
  tokenExpirationTime = null;
  // Clear any scheduled refresh
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
};

export const isTokenExpired = () => {
  if (!accessToken || !tokenExpirationTime) return true;
  return Date.now() >= tokenExpirationTime;
};

// Schedule automatic token refresh
const scheduleTokenRefresh = (expiresIn) => {
  // Clear any existing timer
  if (refreshTimer) {
    clearTimeout(refreshTimer);
  }
  
  // Schedule refresh 3 minutes before token expires (or halfway through if token is shorter)
  const refreshTime = Math.min(expiresIn * 1000 - 180000, (expiresIn * 1000) / 2);
  
  if (refreshTime > 0) {
    refreshTimer = setTimeout(async () => {
      try {
        console.log('Proactively refreshing token');
        await refreshAccessToken();
      } catch (error) {
        console.log('Scheduled token refresh failed:', error.message);
        // Don't dispatch auth-error here as user might still be actively using the app
        // Let the request interceptor handle it when they make their next request
      }
    }, refreshTime);
  }
};

// Create axios instance with base configuration
const apiClient = axios.create({
  baseURL: '/api', // Always use relative path - nginx will proxy to API gateway
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // Enable cookies for refresh tokens
});

// Helper function to create headers with token
const createAuthHeaders = (token = null) => {
  const headers = {
    'Content-Type': 'application/json',
  };
  
  const tokenToUse = token || accessToken;
  if (tokenToUse) {
    headers.Authorization = `Bearer ${tokenToUse}`;
    try {
      const payload = JSON.parse(atob(tokenToUse.split('.')[1]));
      if (payload.sub) {
        headers['X-User-UUID'] = payload.sub;
      }
    } catch (e) {
      console.error("Failed to parse JWT and add X-User-UUID header", e);
    }
  }
  
  return headers;
};

// Custom error class for authentication errors
class AuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthError';
  }
}

// Helper function to make authenticated requests
const makeAuthRequest = async (method, endpoint, data = null, token = null) => {
  let authToken = token || accessToken;

  // If no token (e.g., hard refresh), try to refresh once using cookie
  if (!authToken) {
    try {
      authToken = await refreshAccessToken();
    } catch (_) {
      throw new Error('No auth token available');
    }
  }

  try {
    const config = {
      method,
      url: endpoint,
      baseURL: '/api',
      headers: createAuthHeaders(authToken),
    };

    // For GET requests with data, force Axios to send body
    if (data) {
      config.data = data;
      
      // Ensure Content-Type is set for JSON body
      if (!config.headers['Content-Type']) {
        config.headers['Content-Type'] = 'application/json';
      }
    }

    const response = await apiClient(config);
    return response.data;
  } catch (error) {
    console.error('Detailed error:', error);
    if (error.response?.status === 401) {
      throw new AuthError('Authentication required');
    }
    throw error;
  }
};

// Refresh token function
const refreshAccessToken = async () => {
  if (isRefreshing) {
    // If a refresh is already in progress, wait for it
    return refreshPromise;
  }

  isRefreshing = true;
  refreshPromise = apiClient.post('/auth/refresh')
    .then(response => {
      const { token, expiresIn } = response.data;
      setAccessToken(token, expiresIn);
      return token;
    })
    .catch(error => {
      // Refresh failed, clear any existing token
      clearAccessToken();
      
      // Only dispatch auth-error if it's not a missing refresh token case
      if (error.response?.status !== 400 || 
          !error.response?.data?.message?.includes('Refresh token')) {
        window.dispatchEvent(new CustomEvent('auth-error'));
      }
      
      throw error;
    })
    .finally(() => {
      isRefreshing = false;
      refreshPromise = null;
    });

  return refreshPromise;
};

// Auth API methods (these don't need tokens)
export const authAPI = {
  login: async (email, password) => {
    const response = await apiClient.post('/auth/login', { email, password });
    const { token, expiresIn } = response.data;
    setAccessToken(token, expiresIn);
    return response.data;
  },

  register: async (email, password, profileData = {}) => {
    const payload = {
      email,
      password,
      // Pass-through optional profile fields for Kafka-based profile creation
      name: profileData.name,
      surname: profileData.surname,
      phone: profileData.phone,
    };
    const response = await apiClient.post('/auth/register', payload);
    const { token, expiresIn } = response.data;
    setAccessToken(token, expiresIn);
    return response.data;
  },

  logout: async () => {
    try {
      await apiClient.post('/auth/logout', {}, {
        headers: createAuthHeaders(),
        withCredentials: true
      });
    } catch (error) {
      // Even if logout fails on server, clear local token
      console.log('Server logout failed:', error.message);
    } finally {
      clearAccessToken();
    }
  },

  forgotPassword: async (email) => {
    const response = await apiClient.post('/auth/forgot-password', { email });
    return response.data;
  },

  refreshToken: async () => {
    return refreshAccessToken();
  },

  changePassword: async (currentPassword, newPassword) => {
    // requires auth token in header, use makeAuthRequest for headers mgmt
    const data = await makeAuthRequest('post', '/auth/change-password', { currentPassword, newPassword });
    const { token, expiresIn } = data;
    setAccessToken(token, expiresIn);
    return data;
  },

  changeEmail: async (currentPassword, newEmail) => {
    const data = await makeAuthRequest('post', '/auth/change-email', { currentPassword, newEmail });
    const { token, expiresIn } = data;
    setAccessToken(token, expiresIn);
    return data;
  },

  // Check if user is authenticated (has valid token)
  isAuthenticated: () => {
    return accessToken && !isTokenExpired();
  },

  // Get current user info from token (without making API call)
  getCurrentUserFromToken: () => {
    if (!accessToken) return null;
    try {
      const payload = JSON.parse(atob(accessToken.split('.')[1]));
      return {
        id: payload.sub,
        email: payload.email,
        created_at: payload.created_at, // Include created_at if available in token
        iat: payload.iat // Include issued at time as fallback
      };
    } catch (error) {
      console.log('Error parsing token:', error);
      return null;
    }
  },
};

// User API methods (all require authentication)
export const userAPI = {
  createUser: async (userData, token = null) => {
    return await makeAuthRequest('post', '/user/', userData, token);
  },

  getUserById: async (userId, token = null) => {
    const response = await makeAuthRequest('get', `/user/id/?userId=${userId}`, null, token);
    return response.user;
  },

  getUserByEmail: async (email, token = null) => {
    const response = await makeAuthRequest('get', `/user/email/?email=${encodeURIComponent(email)}`, null, token);
    return response.user;
  },

  updateUser: async (userId, userData, token = null) => {
    const requestData = { 
      id: userId, 
      userId, 
      ...userData 
    };
    return await makeAuthRequest('post', '/user/update/', requestData, token);
  },

  deleteUser: async (userId, token = null) => {
    return await makeAuthRequest('delete', `/user/delete/?userId=${userId}`, null, token);
  },

  getUserAddresses: async (userId, token = null) => {
    return await makeAuthRequest('get', `/user/address/?userId=${userId}`, null, token);
  },

  createUserAddress: async (userId, addressData, token = null) => {
    const requestData = { userId, ...addressData };
    return await makeAuthRequest('post', '/user/address/create', requestData, token);
  },

  updateUserAddress: async (userId, addressData, token = null) => {
    const requestData = { userId, ...addressData };
    return await makeAuthRequest('post', '/user/address/update', requestData, token);
  },

  deleteUserAddress: async (userId, addressData, token = null) => {
    const requestData = { userId, ...addressData };
    return await makeAuthRequest('post', '/user/address/delete', requestData, token);
  },

  convertToStore: async (userId, storeData = {}, token = null) => {
    const requestData = { 
      userId, 
      store_name: storeData.store_name,
      store_description: storeData.store_description,
    };
    return await makeAuthRequest('post', '/user/convert-to-store', requestData, token);
  },
};

// Store API methods (all require authentication)
export const storeAPI = {
  createStore: async (storeData, token = null) => {
    return await makeAuthRequest('post', '/store/', storeData, token);
  },

  getStore: async (storeId, token = null) => {
    // Public GET via gateway
    const response = await apiClient.get(`/store/${storeId}`);
    return response.data;
  },

  updateStore: async (storeId, storeData, token = null) => {
    return await makeAuthRequest('put', `/store/${storeId}`, storeData, token);
  },

  deleteStore: async (storeId, token = null) => {
    return await makeAuthRequest('delete', `/store/${storeId}`, null, token);
  },

  getAllStores: async (page = 1, limit = 10, token = null) => {
    // Public GET via gateway
    return await apiClient.get(`/store/?page=${page}&limit=${limit}`);
  },
};

// Cart API methods (all require authentication)
export const cartAPI = {
  getCart: async (userId, token = null) => {
    return await makeAuthRequest('get', `/cart/${userId}`, null, token);
  },

  addToCart: async (userId, itemData, token = null) => {
    return await makeAuthRequest('post', `/cart/${userId}/items`, itemData, token);
  },

  updateCartItem: async (userId, itemId, quantity, token = null) => {
    return await makeAuthRequest('put', `/cart/${userId}/items/${itemId}`, { quantity }, token);
  },

  removeFromCart: async (userId, itemId, token = null) => {
    return await makeAuthRequest('delete', `/cart/${userId}/items/${itemId}`, null, token);
  },

  clearCart: async (userId, token = null) => {
    return await makeAuthRequest('delete', `/cart/${userId}/clear`, null, token);
  },

  checkoutCart: async (userId, checkoutData, token = null) => {
    const payload = {
        total_price: checkoutData.totalPrice, // Pass the grand total to the backend
        items: checkoutData.items.map(item => {
            const price = parseFloat(item.price) || 0;
            const discount = parseFloat(item.discount_percentage) || 0;
            const finalPrice = discount > 0 ? price * (1 - discount / 100) : price;
            
            return {
                id: item.id || item.item_id,
                item_id: item.item_id,
                quantity: item.quantity,
                name: item.title,
                price: parseFloat(finalPrice.toFixed(2)),
                shipping_price: parseFloat(item.shipping_price) || 0, // Also include shipping price per item
                store_id: item.store_id
            };
        })
    };
    return await makeAuthRequest('post', `/cart/${userId}/checkout`, payload, token);
  },
};

// Saved API methods (all require authentication)
export const savedAPI = {
  getSavedItems: async (userId, page = 1, limit = 20, token = null) => {
    return await makeAuthRequest('get', `/saved/${userId}?page=${page}&limit=${limit}`, null, token);
  },

  addToSaved: async (userId, itemId, token = null) => {
    return await makeAuthRequest('post', `/saved/add/${userId}`, { item_id: itemId }, token);
  },

  removeFromSaved: async (userId, itemId, token = null) => {
    return await makeAuthRequest('delete', `/saved/remove/${userId}/${itemId}`, null, token);
  },

  moveToCart: async (userId, itemId, token = null) => {
    return await makeAuthRequest('post', `/saved/checkout/${userId}/${itemId}`, null, token);
  },

  checkIfSaved: async (userId, itemId, token = null) => {
    return await makeAuthRequest('get', `/saved/check/${userId}/${itemId}`, null, token);
  },
};

// Item API methods
export const itemAPI = {

  getCategories: async () => {
    return await apiClient.get('/item/categories');
  },
  
  // NEW: Add a method to get all brands
  getBrands: async () => {
    return await apiClient.get('/item/brands');
  },

  getItems: async (params = {}) => {
    // This function now robustly handles various filter parameters
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString ? `/item/?${queryString}` : '/item/';
    return await apiClient.get(endpoint);
  },

  // Get items by store ID (public endpoint)
  getItemsByStoreId: async (storeId, params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    const endpoint = queryString ? `/item/store/${storeId}/items?${queryString}` : `/item/store/${storeId}/items`;
    return await apiClient.get(endpoint);
  },

  getItem: async (itemId, token = null) => {
    // Item details are publicly accessible
    const response = await apiClient.get(`/item/${itemId}`);
    return response.data;
  },

  createItem: async (itemData, token = null) => {
    return await makeAuthRequest('post', '/item/create', itemData, token);
  },

  // Create item with images using event-driven flow
  createItemWithImages: async (itemData, images, token = null) => {
    // Validate images first
    itemAPI.validateImages(images);
    itemAPI.validateDescription(itemData.description, images);

    // Process images to base64
    const processedImages = await Promise.all(
      images.map((file, index) => {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            resolve({
              data: reader.result, // base64 data URL
              name: file.name,
              type: file.type,
              size: file.size,
              index: index === 0 ? 'main' : (index + 1).toString()
            });
          };
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      })
    );

    // Create item with processed images
    const itemDataWithImages = {
      ...itemData,
      images: processedImages
    };

    return await makeAuthRequest('post', '/item/create', itemDataWithImages, token);
  },

  updateItem: async (itemId, itemData, token = null) => {
    return await makeAuthRequest('post', `/item/${itemId}/update`, itemData, token);
  },

  deleteItem: async (itemId, token = null) => {
    return await makeAuthRequest('post', `/item/${itemId}/delete`, {}, token);
  },

  // Get item images
  getItemImages: async (itemId, token = null) => {
    return await makeAuthRequest('get', `/item/${itemId}/images`, null, token);
  },

  // Check if item images are still being processed (useful for polling after createItemWithImages)
  checkImageProcessingStatus: async (itemId, token = null) => {
    try {
      const item = await makeAuthRequest('get', `/item/${itemId}`, null, token);
      return {
        processing: item.main_image_id === null, // Images still processing if no main image
        hasImages: item.main_image_id !== null,
        item
      };
    } catch (error) {
      throw error;
    }
  },

  // Poll for image processing completion
  pollImageProcessing: async (itemId, token = null, maxAttempts = 10, intervalMs = 2000) => {
    let attempts = 0;
    
    while (attempts < maxAttempts) {
      try {
        const status = await itemAPI.checkImageProcessingStatus(itemId, token);
        
        if (!status.processing) {
          return status; // Processing complete
        }
        
        // Wait before next check
        await new Promise(resolve => setTimeout(resolve, intervalMs));
        attempts++;
      } catch (error) {
        throw error;
      }
    }
    
    throw new Error('Image processing timeout - please check item status manually');
  },

  // Validate image size (max 1MB each, max 4 images)
  validateImages: (images) => {
    if (images.length > 4) {
      throw new Error('Maximum 4 images allowed');
    }
    
    const maxSize = 1024 * 1024; // 1MB
    for (let i = 0; i < images.length; i++) {
      if (images[i].size > maxSize) {
        throw new Error(`Image ${i + 1} is too large. Maximum size is 1MB.`);
      }
    }
    
    return true;
  },

  // Validate description with images (max 4MB total)
  validateDescription: (description, images = []) => {
    const descriptionSize = new Blob([description]).size;
    const totalImageSize = images.reduce((total, image) => total + image.size, 0);
    const totalSize = descriptionSize + totalImageSize;
    const maxTotalSize = 4 * 1024 * 1024; // 4MB
    
    if (totalSize > maxTotalSize) {
      throw new Error('Description with images exceeds 4MB limit');
    }
    
    return true;
  },
};

// Order API methods (all require authentication)
export const orderAPI = {
  createOrder: async (orderData, token = null) => {
    return await makeAuthRequest('post', '/order/create', orderData, token);
  },

  getOrder: async (orderId, token = null) => {
    return await makeAuthRequest('get', `/order/${orderId}`, null, token);
  },

  getUserOrders: async (userId, token = null) => {
    return await makeAuthRequest('get', `/order/user/${userId}`, null, token);
  },

  getStoreOrders: async (storeId, { page = 1, limit = 10, sort = 'desc', status = null } = {}, token = null) => {
    const params = new URLSearchParams({ page, limit, sort });
    if (status) params.set('status', status);
    return await makeAuthRequest('get', `/order/store/${storeId}?${params.toString()}`, null, token);
  },

  updateOrderStatus: async (orderId, status, token = null) => {
    return await makeAuthRequest('post', `/order/update/${orderId}`, { status }, token);
  },

  updateOrderShipment: async (orderId, shipment_code, nextStatus = null, token = null) => {
    const body = { shipment_code };
    if (nextStatus) body.status = nextStatus;
    return await makeAuthRequest('post', `/order/update/${orderId}`, body, token);
  },

  cancelOrder: async (orderId, token = null) => {
    return await makeAuthRequest('delete', `/order/${orderId}`, null, token);
  },
};

// Review API methods (all require authentication)
export const reviewAPI = {
  // Public fetch of reviews by item (auth ignored per requirement)
  getReviewsByItem: async (itemId) => {
    // Default first page
    return await apiClient.get(`/review/item/?itemId=${itemId}`);
  },
  getReviewsByItem: async (itemId, page = 1, limit = 10) => {
    return await apiClient.get(`/review/item/?itemId=${itemId}&page=${page}&limit=${limit}`);
  },

  // Public fetch of reviews by user (auth ignored per requirement)
  getReviewsByUser: async (userId) => {
    return await apiClient.get(`/review/user/?userId=${userId}`);
  },

  // Auth required via gateway for create/delete
  createReview: async (reviewData, token = null) => {
    return await makeAuthRequest('post', '/review/', reviewData, token);
  },

  deleteReview: async (reviewId, token = null) => {
    // review service expects body { reviewId }
    return await makeAuthRequest('delete', `/review/`, { reviewId }, token);
  },

  // Public summary endpoint (no auth)
  getItemReviewSummary: async (itemId) => {
    return await apiClient.get(`/review/summary?itemId=${itemId}`);
  },
};

// Upload API methods (for image uploads)
export const uploadAPI = {
  uploadItemImage: async (itemId, imageIndex, imageFile, token = null) => {
    const formData = new FormData();
    formData.append('image', imageFile);
    formData.append('itemId', itemId);
    formData.append('imageIndex', imageIndex);

    // Create headers without Content-Type for FormData (Axios will set it automatically with boundary)
    const authHeaders = createAuthHeaders(token);
    delete authHeaders['Content-Type']; // Remove Content-Type so Axios can set it correctly

    const config = {
      method: 'post',
      url: '/upload/item-image',
      baseURL: '/api',
      headers: authHeaders,
      data: formData
    };

    const response = await apiClient(config);
    return response.data;
  },

  deleteItemImages: async (itemId, token = null) => {
    return await makeAuthRequest('delete', `/upload/item-images/${itemId}`, null, token);
  },

  uploadStoreImage: async (storeId, imageFile, token = null) => {
    console.log('uploadStoreImage called with storeId:', storeId);
    console.log('uploadStoreImage called with imageFile:', imageFile);
    
    const formData = new FormData();
    formData.append('image', imageFile);
    formData.append('storeId', storeId); // Pass store ID in form data

    console.log('FormData contents:');
    for (let [key, value] of formData.entries()) {
      console.log(key, value);
    }

    // Create headers manually without Content-Type for FormData
    const headers = {};
    
    const authToken = token || accessToken;
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
      try {
        const payload = JSON.parse(atob(authToken.split('.')[1]));
        if (payload.sub) {
          headers['X-User-UUID'] = payload.sub;
        }
      } catch (e) {
        console.error("Failed to parse JWT and add X-User-UUID header", e);
      }
    }

    console.log('Request headers (no Content-Type):', headers);

    // Use axios directly instead of apiClient to avoid default headers
    const response = await axios({
      method: 'post',
      url: '/api/upload/store-image',
      headers: headers,
      data: formData,
      timeout: 30000,
      withCredentials: true,
    });

    console.log('Upload response:', response.data);
    return response.data;
  },

  // Validate image size (max 1MB each, max 4 images)
  validateImages: (images) => {
    if (images.length > 4) {
      throw new Error('Maximum 4 images allowed');
    }
    
    const maxSize = 1024 * 1024; // 1MB
    for (let i = 0; i < images.length; i++) {
      if (images[i].size > maxSize) {
        throw new Error(`Image ${i + 1} is too large. Maximum size is 1MB.`);
      }
    }
    
    return true;
  },

  // Helper function to upload multiple images for an item
  uploadItemImages: async (itemId, images, token = null) => {
    const uploadPromises = images.map(async (image, index) => {
      const imageIndex = index === 0 ? 'main' : (index + 1).toString();
      return await uploadAPI.uploadItemImage(itemId, imageIndex, image, token);
    });
    
    return Promise.all(uploadPromises);
  },
};

// Health check method (no auth required)
export const healthAPI = {
  checkHealth: async (service) => {
    const response = await apiClient.get(`/${service}/health`);
    return response.data;
  },
};

// Export the configured axios instance for custom requests
export default apiClient;

// Utility functions for external use
export const isAuthenticated = () => authAPI.isAuthenticated();
export const getCurrentUser = () => authAPI.getCurrentUserFromToken();

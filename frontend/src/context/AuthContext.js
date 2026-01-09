import React, { createContext, useContext, useState, useEffect } from 'react';
import { authAPI, userAPI, storeAPI, getAccessToken, isTokenExpired } from '../services/api';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// Export AuthContext for components that need direct access
export { AuthContext };

// Export the fetchFullUserProfile function
export const fetchFullUserProfile = async (userId) => {
  // This will be redefined inside AuthProvider, this is just for ESLint
  return null;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [storeProfile, setStoreProfile] = useState(null);
  const [isStore, setIsStore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Check if user is logged in on app start
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        // Try to refresh token, but don't wait too long
        console.log('Attempting to restore session from refresh token...');
        
        // Set a timeout for the refresh attempt
        const refreshPromise = authAPI.refreshToken();
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Refresh timeout')), 3000)
        );
        
        await Promise.race([refreshPromise, timeoutPromise]);
        
        // If refresh successful, get user info from the new token
        const userInfo = authAPI.getCurrentUserFromToken();
        if (userInfo) {
          console.log('Session restored successfully');
          setUser(userInfo);
          
          // Fetch full user profile
          await fetchFullUserProfile(userInfo.id);
        }
      } catch (error) {
        console.log('No valid session found on startup:', error.message);
        // This is normal for first-time visitors or when refresh token is expired
      } finally {
        setLoading(false);
      }
    };

    initializeAuth();

    // Listen for auth errors from axios interceptor
    const handleAuthError = () => {
      console.log('Auth error received, clearing user state');
      setUser(null);
      setUserProfile(null);
      setStoreProfile(null);
      setIsStore(false);
      setError('Your session has expired. Please log in again.');
    };

    window.addEventListener('auth-error', handleAuthError);
    return () => {
      window.removeEventListener('auth-error', handleAuthError);
    };
  }, []);

  const fetchFullUserProfile = async (userId) => {
    try {
      console.log('Fetching profile for user ID:', userId);
      
      // First try to fetch as a store
      try {
        const storeData = await storeAPI.getStore(userId);
        console.log('Fetching store profile:', storeData);
        setStoreProfile(storeData);
        setIsStore(true);
        setUserProfile(null);
        return storeData;
      } catch (storeError) {
        if (storeError.response?.status !== 404) {
          console.log('Error fetching store profile:', storeError);
        }
      }
      
      // If not a store, try to fetch as a user
      const userData = await userAPI.getUserById(userId);
      console.log('User profile found:', userData);
      setUserProfile(userData);
      setIsStore(false);
      setStoreProfile(null);
      return userData;
    } catch (error) {
      if (error.response?.status === 404) {
        console.log('User profile not found in user service');
        // Don't create profile here - this should happen during registration
        // Return null so calling code knows profile doesn't exist
        return null;
      } else {
        console.log('Error fetching user profile, status:', error.response?.status);
        console.log('Error details:', {
          status: error.response?.status,
          statusText: error.response?.statusText,
          data: error.response?.data,
          headers: error.response?.headers,
          config: {
            url: error.config?.url,
            method: error.config?.method,
            headers: error.config?.headers
          },
          message: error.message,
          stack: error.stack
        });
        
        // If it's an authorization error, the token might be invalid
        if (error.response?.status === 401 || error.response?.status === 403) {
          console.log('Token appears to be invalid, clearing auth state');
          setUser(null);
          setUserProfile(null);
          setStoreProfile(null);
          setIsStore(false);
        }
        
        return null;
      }
    }
  };

  // Function to refresh user profile data
  const refreshUserProfile = async () => {
    if (user?.id) {
      return await fetchFullUserProfile(user.id);
    }
    return null;
  };

  // Function to refresh store profile data specifically
  const refreshStoreProfile = async () => {
    if (user?.id && isStore) {
      try {
        console.log('Refreshing store profile for user ID:', user.id);
        const storeData = await storeAPI.getStore(user.id);
        console.log('Store profile refreshed:', storeData);
        setStoreProfile(storeData);
        return storeData;
      } catch (error) {
        console.log('Error refreshing store profile:', error);
        if (error.response?.status === 404) {
          // Store no longer exists, update state
          setStoreProfile(null);
          setIsStore(false);
        }
        return null;
      }
    }
    return null;
  };

  const login = async (email, password) => {
    try {
      setError(null);
      setLoading(true);

      const data = await authAPI.login(email, password);

      console.log('Login successful, token stored in memory with automatic refresh. TOKEN: ' + getAccessToken());

      // Get user info from the token (more reliable than response data)
      const userInfo = authAPI.getCurrentUserFromToken();
      if (userInfo) {
        setUser(userInfo);
        
        // Fetch full user profile from user service
        await fetchFullUserProfile(userInfo.id);
      } else {
        // Fallback to response data if token parsing fails
        const userAuthData = {
          id: data.userId,
          email: data.email
        };
        setUser(userAuthData);
        
        await fetchFullUserProfile(data.userId);
      }
      
      return { success: true };
    } catch (error) {
      const errorMessage = error.response?.data?.error || error.response?.data?.message || error.message || 'Login failed';
      setError(errorMessage);
      return { success: false, error: errorMessage };
    } finally {
      setLoading(false);
    }
  };

  const register = async (email, password, userData = {}) => {
    try {
      setError(null);
      setLoading(true);

      // Register with auth service. This also triggers the Kafka event.
      const authData = await authAPI.register(email, password, userData);

      console.log('Registration successful, proceeding with optimistic profile update.');

      // Get user info from the newly acquired token.
      const userInfo = authAPI.getCurrentUserFromToken();
      
      // Prepare an optimistic profile with the data we already have.
      const optimisticProfile = {
          id: userInfo ? userInfo.id : authData.userId,
          email: userInfo ? userInfo.email : authData.email,
          name: userData.name || '',
          surname: userData.surname || '',
          phone: userData.phone || '',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
      };

      // Set auth state
      setUser(userInfo || { id: authData.userId, email: authData.email });
      
      // OPTIMISTIC UPDATE: Set the user profile immediately for a fast UI response.
      setUserProfile(optimisticProfile);
      setIsStore(false); // A new user is never a store
      setStoreProfile(null);

      console.log('Optimistic user profile set:', optimisticProfile);
      
      return { success: true, message: 'Registration successful!' };
    } catch (error) {
      const errorMessage = error.response?.data?.error || error.response?.data?.message || error.message || 'Registration failed';
      setError(errorMessage);
      return { success: false, error: errorMessage };
    } finally {
      setLoading(false);
    }
  };

  // Ensure user profile exists via Kafka after registration/login (no direct create)
  const ensureUserProfile = async (userId, profileInput = {}) => {
    try {
      // Try to fetch existing profile quickly
      const existing = await userAPI.getUserById(userId);
      if (existing) {
        setUserProfile(existing);
        setIsStore(false);
        setStoreProfile(null);
        return existing;
      }
    } catch (err) {
      if (err.response?.status !== 404) {
        console.log('Error fetching profile during ensureUserProfile:', err.message);
      }
    }

    // If not found (404), wait/poll for Kafka-created profile
    return await waitForProfileCreation(userId, 10, 700);
  };

  const waitForProfileCreation = async (userId, maxRetries = 10, delay = 1000) => {
    for (let i = 0; i < maxRetries; i++) {
      try {
        console.log(`Waiting for profile creation (attempt ${i + 1}/${maxRetries})...`);
        const response = await userAPI.getUserById(userId);
        if (response) {
          console.log('Profile found via Kafka event processing:', response);
          setUserProfile(response);
          return response;
        }
      } catch (error) {
        // Profile not found yet, keep waiting
        if (error.response?.status !== 404) {
          console.error('Error checking for profile:', error);
        }
      }
      
      // Wait before next attempt
      await new Promise(resolve => setTimeout(resolve, delay));
    }
    
    console.warn('Profile creation timeout - proceeding without profile');
    return null;
  };

  const updateUserProfile = async (userId, profileData) => {
    try {
      // Always include the email field from the current user
      const dataWithEmail = {
        email: user?.email,
        ...profileData
      };
      const response = await userAPI.updateUser(userId, dataWithEmail);
      const updatedUser = response?.user || response?.data?.user || response;
      setUserProfile(updatedUser);
      return { success: true };
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Failed to update profile. Please try again.';
      return { success: false, error: errorMessage };
    }
  };

  const convertToStore = async (storeData) => {
    try {
      setLoading(true);
      
      const conversionResponse = await userAPI.convertToStore(user.id, storeData);
      
      if (conversionResponse.message && conversionResponse.storeId) {
        await fetchFullUserProfile(user.id);
        
        return { 
          success: true, 
          message: 'Successfully converted to store account! Redirecting to store management...' 
        };
      } else {
        return { 
          success: false, 
          error: conversionResponse.error || 'Failed to convert to store' 
        };
      }
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Failed to convert user to store. Please try again.';
      return { success: false, error: errorMessage };
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    try {
      await authAPI.logout();
    } catch (error) {
      // Even if server logout fails, clear local state
      console.log('Server logout failed:', error.message);
    } finally {
      setUser(null);
      setUserProfile(null);
      setStoreProfile(null);
      setIsStore(false);
      setError(null);
    }
  };

  const clearError = () => {
    setError(null);
  };

  // Function to create a basic user profile as fallback
  const createBasicUserProfile = async (userData = {}) => {
    if (!user?.id || !user?.email) {
      console.error('Cannot create profile: missing user ID or email');
      return null;
    }

    // First check if profile already exists
    try {
      const existingProfile = await userAPI.getUserById(user.id);
      if (existingProfile) {
        console.log('Profile already exists, updating with new data');
        setUserProfile(existingProfile);
        
        // Update with provided data if any
        if (userData.name || userData.surname || userData.phone) {
          const updateResult = await updateUserProfile(user.id, {
            email: user.email, // Include required email field
            ...userData
          });
          if (updateResult.success) {
            return existingProfile;
          }
        }
        return existingProfile;
      }
    } catch (error) {
      // Profile doesn't exist, this shouldn't happen in the new architecture
      // But if it does, we'll log it and continue
      console.warn('Profile not found for authenticated user - this may indicate a Kafka processing issue');
    }

    return null;
  };

  const value = {
    user,
    userProfile,
    storeProfile,
    isStore,
    loading,
    error,
    login,
    register,
    logout,
    clearError,
    updateUserProfile,
    convertToStore,
    fetchFullUserProfile,
    refreshUserProfile,
    refreshStoreProfile,
    setUserProfile,
    createBasicUserProfile,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
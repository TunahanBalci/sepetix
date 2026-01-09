import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { storeAPI } from '../services/api';
import StoreCard from '../components/StoreCard';

import './Stores.css';

const Stores = () => {
  const { user } = useAuth();
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchStores();
  }, []);

  const fetchStores = async () => {
    try {
      setLoading(true);
      setError('');
      
      // Try to use the storeAPI service, but handle the case where user is not authenticated
      let response;
      try {
        response = await storeAPI.getAllStores();
      } catch (authError) {
        // If authentication fails, try to make a direct API call without auth
        if (authError.message === 'No auth token available') {
          console.log('User not authenticated, trying public API call...');
          const publicResponse = await fetch('/api/store/');
          if (publicResponse.ok) {
            response = await publicResponse.json();
          } else {
            throw new Error(`HTTP ${publicResponse.status}: ${publicResponse.statusText}`);
          }
        } else {
          throw authError;
        }
      }
      
      console.log('Stores API response:', response);
      
      // The storeAPI call returns an Axios response object, where the body is `response.data`.
      // The fallback fetch returns the JSON body directly.
      // In both cases, the backend service sends an object like: { stores: [...] }
      const responseData = response.data || response; // Handles both Axios and fetch responses

      let storesArray = [];
      if (responseData && Array.isArray(responseData.stores)) {
        storesArray = responseData.stores;
      } else if (Array.isArray(responseData)) {
        // Fallback for an unexpected raw array response
        storesArray = responseData;
      } else {
        console.warn('Unexpected response structure:', response);
        storesArray = [];
      }
      
      setStores(storesArray);
    } catch (error) {
      console.error('Error fetching stores:', error);
      setError('Failed to load stores: ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
  };

  // Filter stores based on search term
  const filteredStores = Array.isArray(stores) 
    ? stores.filter(store =>
        store && store.name && store.name.toLowerCase().includes(searchTerm.toLowerCase())
      )
    : [];

  if (loading) {
    return (
      <div className="stores-container">
        <div className="loading">Loading stores...</div>
      </div>
    );
  }

  return (
    <div className="stores-container">
      <div className="stores-header">
        <h1>All Stores</h1>
        <p>Discover amazing stores and their products</p>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="stores-controls">
        <div className="search-box">
          <input
            type="text"
            placeholder="Search stores..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="search-input"
          />
        </div>
      </div>

      <div className="stores-content">
        {filteredStores.length === 0 ? (
          <div className="empty-state">
            <h3>No stores found</h3>
            <p>
              {searchTerm 
                ? 'Try adjusting your search terms.' 
                : 'No stores have been created yet.'
              }
            </p>
          </div>
        ) : (
          <div className="stores-grid">
            {filteredStores.map(store => (
              <StoreCard 
                key={store.id} 
                store={store}
              />
            ))}
          </div>
        )}
      </div>

    </div>
  );
};

export default Stores;
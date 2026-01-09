import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import ItemCard from '../components/ItemCard';

import './StorePage.css';
import './StoreManagement.css';

const StorePage = () => {
  const { storeId } = useParams();
  const navigate = useNavigate();
  const [store, setStore] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [storeLoading, setStoreLoading] = useState(true);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [error, setError] = useState('');
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 0,
    totalItems: 0,
    hasNextPage: false,
    hasPrevPage: false
  });

  const getStoreImageUrl = (storeId) => `/nfs/images/stores/${storeId}.png`;

  const handleStoreImageError = (e) => {
    e.target.src = '/nfs/images/stores/default.png';
  };

  useEffect(() => {
    if (storeId) {
      fetchStoreDetails();
      fetchStoreItems();
    }
  }, [storeId]);

  const fetchStoreDetails = async () => {
    try {
      console.log('Fetching store details for store ID:', storeId);
      
      // Use public endpoint - no authentication required
      const response = await fetch(`/api/store/${storeId}`);
      
      if (response.ok) {
        const storeData = await response.json();
        setStore(storeData);
      } else {
        throw new Error('Store not found');
      }
      setStoreLoading(false);
    } catch (error) {
      console.error('Error fetching store details:', error);
      setError('Failed to load store details');
      setStoreLoading(false);
    }
  };

  const fetchStoreItems = async (page = 1) => {
    try {
      console.log(`Fetching items for store ${storeId}, page ${page}`);
      
      // Use the same endpoint structure as StoreManagement page
      const response = await fetch(`/api/item/store/${storeId}/items?page=${page}&limit=20`);
      
      if (response.ok) {
        const responseData = await response.json();
        console.log('Store items response:', responseData);
        setItems(responseData.items || []);
        setPagination(responseData.pagination || {});
      } else {
        throw new Error('Failed to fetch items');
      }
      setItemsLoading(false);
    } catch (error) {
      console.error('Error fetching store items:', error);
      setError('Failed to load store items');
      setItemsLoading(false);
    }
  };

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= pagination.totalPages) {
      setPagination(prev => ({ ...prev, currentPage: newPage }));
      setItemsLoading(true);
      fetchStoreItems(newPage);
    }
  };

  useEffect(() => {
    setLoading(storeLoading || itemsLoading);
  }, [storeLoading, itemsLoading]);

  if (loading && pagination.currentPage === 1) {
    return (
      <div className="store-management-container">
        <div className="loading-container">Loading store...</div>
      </div>
    );
  }

  if (error && !store) {
    return (
      <div className="store-management-container">
        <div className="error-message">{error}</div>
        <button onClick={() => navigate(-1)} className="back-btn">
          Go Back
        </button>
      </div>
    );
  }

  return (
    <div className="store-management-container">
      {/* Store Header */}
      {store && (
        <div className="store-header">
          <div className="storepage-store-image">
            <img 
              src={getStoreImageUrl(store.id)}
              alt={store.name}
              className="storepage-store-logo"
              onError={handleStoreImageError}
            />
          </div>
          <div className="store-details">
            <h1 className="store-name">{store.name}</h1>
            <p className="store-created">
              Store since {new Date(store.created_at).toLocaleDateString('en-GB')}
            </p>
          </div>
        </div>
      )}

      {error && <div className="error-message">{error}</div>}

      {/* Store Items Section */}
      <div className="store-content">
        <div className="items-section">
          <div className="section-header">
            <h2>All Products</h2>
            {pagination.totalItems > 0 && (
              <span className="items-count">
                ({pagination.totalItems} item{pagination.totalItems !== 1 ? 's' : ''})
              </span>
            )}
          </div>

          {itemsLoading && pagination.currentPage === 1 ? (
            <div className="loading-spinner">Loading products...</div>
          ) : items.length > 0 ? (
            <>
              <div className="items-grid">
                {items.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    isEditable={false}
                    showQuickAdd={true}
                  />
                ))}
              </div>

              {/* Pagination */}
              {pagination.totalPages > 1 && (
                <div className="pagination">
                  <button 
                    onClick={() => handlePageChange(pagination.currentPage - 1)}
                    disabled={!pagination.hasPrevPage || itemsLoading}
                    className="pagination-btn"
                  >
                    Previous
                  </button>
                  
                  <div className="pagination-info">
                    Page {pagination.currentPage} of {pagination.totalPages}
                  </div>
                  
                  <button 
                    onClick={() => handlePageChange(pagination.currentPage + 1)}
                    disabled={!pagination.hasNextPage || itemsLoading}
                    className="pagination-btn"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state">
              <p>No products found.</p>
              <p>This store hasn't listed any products yet.</p>
            </div>
          )}
        </div>
      </div>

    </div>
  );
};

export default StorePage;

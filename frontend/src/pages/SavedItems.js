import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { savedAPI, itemAPI } from '../services/api';
import { useToast } from '../components/ToastProvider';
import ItemCard from '../components/ItemCard';

import './SavedItems.css';

const SavedItems = () => {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const [savedItems, setSavedItems] = useState([]);
  const [savedLoading, setSavedLoading] = useState(true);
  const [error, setError] = useState('');
  const [movingItems, setMovingItems] = useState(new Set());
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  useEffect(() => {
    if (loading) return;
    
    if (!user) {
      navigate('/login');
      return;
    }

    loadSavedItems();
  }, [user, loading, navigate]);

  const loadSavedItems = async (pageNum = 1, append = false) => {
    try {
      if (!append) setSavedLoading(true);
      setError('');
      
      const response = await savedAPI.getSavedItems(user.id, pageNum, 20);
      const data = response.data || response;
      
      if (data.saved_items && Array.isArray(data.saved_items) && data.saved_items.length > 0) {
        const basicItems = data.saved_items;
        
        // Fetch full details for each item
        const itemDetailPromises = basicItems.map(item => itemAPI.getItem(item.item_id));
        const fullItemDetails = await Promise.all(itemDetailPromises);

        // Merge the full item details with the saved item data
        const itemDetailsMap = new Map(fullItemDetails.map(d => [d.item.id, d.item]));
        const enrichedItems = basicItems.map(basicItem => ({
            ...itemDetailsMap.get(basicItem.item_id), // Full details from item service
            ...basicItem, // Contains saved_item_id and item_id
        }));
        
        if (append) {
          setSavedItems(prev => [...prev, ...enrichedItems]);
        } else {
          setSavedItems(enrichedItems);
        }
        
        setHasMore(data.saved_items.length === 20);
      } else {
        if (!append) setSavedItems([]);
        setHasMore(false);
      }
    } catch (error) {
      console.error('Error loading saved items:', error);
      setError('Failed to load saved items');
      if (!append) setSavedItems([]);
    } finally {
      setSavedLoading(false);
    }
  };

  const handleRemoveFromSaved = async (itemId) => {
    try {
      setMovingItems(prev => new Set([...prev, itemId]));
      await savedAPI.removeFromSaved(user.id, itemId);
      
      // Remove from local state
      setSavedItems(prev => prev.filter(item => item.item_id !== itemId));
    } catch (error) {
      console.error('Error removing from saved:', error);
      setError('Failed to remove item from saved list');
    } finally {
      setMovingItems(prev => {
        const newSet = new Set(prev);
        newSet.delete(itemId);
        return newSet;
      });
    }
  };

  const handleMoveToCart = async (itemId) => {
    try {
      setMovingItems(prev => new Set([...prev, itemId]));
      
      // Use the saved API to move item to cart
      await savedAPI.moveToCart(user.id, itemId);
      
      // Remove from saved items list
      setSavedItems(prev => prev.filter(item => item.item_id !== itemId));
      
      showSuccess('Item moved to cart successfully!');
    } catch (error) {
      console.error('Error moving to cart:', error);
      showError('Failed to move item to cart');
    } finally {
      setMovingItems(prev => {
        const newSet = new Set(prev);
        newSet.delete(itemId);
        return newSet;
      });
    }
  };

  const handleMoveAllToCart = async () => {
    if (savedItems.length === 0) return;

    if (!window.confirm(`Move all ${savedItems.length} items to cart?`)) {
      return;
    }

    try {
      setSavedLoading(true);
      
      const movePromises = savedItems.map(item => savedAPI.moveToCart(user.id, item.item_id));
      await Promise.all(movePromises);
      
      setSavedItems([]);
      showSuccess('All items moved to cart successfully!');
    } catch (error) {
      console.error('Error moving all to cart:', error);
      showError('Failed to move all items to cart');
      loadSavedItems();
    } finally {
      setSavedLoading(false);
    }
  };

  const handleClearAllSaved = async () => {
    if (savedItems.length === 0) return;

    if (!window.confirm(`Remove all ${savedItems.length} items from saved list? This action cannot be undone.`)) {
      return;
    }

    try {
      setSavedLoading(true);
      
      const removePromises = savedItems.map(item => savedAPI.removeFromSaved(user.id, item.item_id));
      await Promise.all(removePromises);
      
      setSavedItems([]);
    } catch (error) {
      console.error('Error clearing saved items:', error);
      setError('Failed to clear saved items');
      loadSavedItems();
    } finally {
      setSavedLoading(false);
    }
  };

  const loadMoreItems = () => {
    if (hasMore && !savedLoading) {
      const nextPage = page + 1;
      setPage(nextPage);
      loadSavedItems(nextPage, true);
    }
  };

  if (savedLoading && page === 1) {
    return (
      <div className="page-container">
        <div className="loading-container">Loading saved items...</div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>Saved Items</h1>
        <p>Items you've saved for later</p>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="saved-content">
        {savedItems.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
            </div>
            <h3>No saved items yet</h3>
            <p>Items you save will appear here</p>
            <button 
              className="btn btn-primary"
              onClick={() => navigate('/')}
            >
              Browse Items
            </button>
          </div>
        ) : (
          <>
            <div className="saved-actions">
              <div className="actions-left">
                <span className="items-count">{savedItems.length} saved item{savedItems.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="actions-right">
                <button 
                  className="btn btn-primary move-all-btn"
                  onClick={handleMoveAllToCart}
                  disabled={savedLoading || savedItems.length === 0}
                >
                  Move All to Cart
                </button>
                <button 
                  className="btn btn-secondary clear-all-btn"
                  onClick={handleClearAllSaved}
                  disabled={savedLoading || savedItems.length === 0}
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="saved-items-grid">
              {savedItems.map((item) => {
                const isMoving = movingItems.has(item.item_id);
                
                return (
                  <div key={item.saved_item_id} className={`saved-item-wrapper ${isMoving ? 'moving' : ''}`}>
                    <ItemCard 
                      item={item}
                      isEditable={false}
                      showSavedIcon={false}
                      showQuickAdd={false}
                    />
                    <div className="saved-item-actions">
                      <button 
                        className="btn btn-primary move-to-cart-btn"
                        onClick={() => handleMoveToCart(item.item_id)}
                        disabled={isMoving}
                      >
                        {isMoving ? 'Moving...' : 'Move to Cart'}
                      </button>
                      <button 
                        className="btn btn-outline remove-from-saved-btn"
                        onClick={() => handleRemoveFromSaved(item.item_id)}
                        disabled={isMoving}
                        title="Remove from saved"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {hasMore && (
              <div className="load-more-container">
                <button 
                  className="btn btn-outline load-more-btn"
                  onClick={loadMoreItems}
                  disabled={savedLoading}
                >
                  {savedLoading ? 'Loading...' : 'Load More'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

    </div>
  );
};

export default SavedItems;
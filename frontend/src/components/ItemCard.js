import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { savedAPI, cartAPI, reviewAPI } from '../services/api';
import StarRating from './StarRating';
import './ItemCard.css';

const ItemCard = ({ item, onEdit, onDelete, isEditable = false, showSavedIcon = true, showQuickAdd = false, showReviewCTA = false, onLeaveReview }) => {
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAddingToCart, setIsAddingToCart] = useState(false);
  const navigate = useNavigate();
  const { user, isStore } = useAuth();
  const [reviewSummary, setReviewSummary] = useState(null);

  useEffect(() => {
    // Check if item is saved when component mounts
    if (user && item.id && showSavedIcon && !isStore) {
      checkIfSaved();
    }
    // review summary if provided or fetch if missing
    if (item?.review_summary && (item.review_summary.totalReviews > 0)) {
      setReviewSummary(item.review_summary);
    } else {
      const iid = item.id || item.item_id;
      if (iid) {
        reviewAPI.getItemReviewSummary(iid).then((resp) => {
          const data = resp.data || resp;
          if (data.totalReviews > 0) setReviewSummary({ totalReviews: data.totalReviews, averageRating: data.averageRating });
        }).catch(()=>{});
      }
    }
  }, [user, item.id, showSavedIcon, isStore]);

  const checkIfSaved = async () => {
    try {
      console.log('Checking if item is saved:', { userId: user.id, itemId: item.id });
      const response = await savedAPI.checkIfSaved(user.id, item.id);
      console.log('Check saved response:', response);
      const data = response.data || response;
      setIsSaved(data.isSaved || false);
    } catch (error) {
      console.error('Error checking if item is saved:', error);
      console.error('Error details:', error.response);
    }
  };

  const handleCardClick = (e) => {
    // Don't navigate if clicking on action buttons, saved icon, or quick add button
    if (e.target.closest('.item-actions') || 
        e.target.closest('.edit-btn') || 
        e.target.closest('.delete-btn') ||
        e.target.closest('.saved-icon') ||
        e.target.closest('.quick-add-btn')) {
      return;
    }
    const itemId = item.id || item.item_id;
    if (itemId) navigate(`/item/${itemId}`);
  };

  const handleSavedClick = async (e) => {
    e.stopPropagation();
    
    if (!user) {
      navigate('/login');
      return;
    }
    if (isStore) {
      return; // store users cannot save items
    }

    try {
      setIsSaving(true);
      console.log('Toggling saved status:', { userId: user.id, itemId: item.id, currentlySaved: isSaved });
      
      if (isSaved) {
        console.log('Removing from saved...');
        const response = await savedAPI.removeFromSaved(user.id, item.id);
        console.log('Remove from saved response:', response);
        setIsSaved(false);
      } else {
        console.log('Adding to saved...');
        const response = await savedAPI.addToSaved(user.id, item.id);
        console.log('Add to saved response:', response);
        setIsSaved(true);
      }
    } catch (error) {
      console.error('Error toggling saved status:', error);
      console.error('Error details:', error.response);
      // Revert optimistic update
      setIsSaved(!isSaved);
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickAddToCart = async (e) => {
    e.stopPropagation();
    
    if (!user) {
      navigate('/login');
      return;
    }
    if (isStore) {
      return; // store users cannot add to cart
    }

    if (item.stock <= 0) {
      return;
    }

    try {
      setIsAddingToCart(true);
      console.log('Adding to cart:', { userId: user.id, itemId: item.id });
      const response = await cartAPI.addToCart(user.id, {
        item_id: item.id,
        quantity: 1
      });
      console.log('Add to cart response:', response);
      
      // Show brief success indication
      // TODO: Replace with toast notification
      // For now, just a brief visual feedback via CSS class
      setTimeout(() => setIsAddingToCart(false), 1000);
    } catch (error) {
      console.error('Error adding to cart:', error);
      console.error('Error details:', error.response);
      setIsAddingToCart(false);
    }
  };

  const handleDelete = async () => {
      // No confirmation here - this will be handled by the parent component
      setIsDeleting(true);
      try {
        // The onDelete prop now triggers the parent's confirmation modal
        await onDelete(item.id); 
      } catch (error) {
        console.error('Error in delete process:', error);
      } finally {
        // The parent component will manage the loading state
        // after confirmation, so we can reset it here or let the parent handle it.
        // For a cleaner UX, we'll let the parent manage the final state.
        // setIsDeleting(false); // This can be removed as the parent modal takes over.
      }
  };

  const getStockBadge = () => {
    if (item.stock <= 0) {
      return { text: 'Out of Stock', className: 'out-of-stock' };
    } else if (item.stock < 10) {
      return { text: `${item.stock} Left`, className: 'very-low-stock' };
    } else if (item.stock < 20) {
      return { text: 'Low Stock', className: 'low-stock' };
    }
    return null; // Don't show badge for stock >= 20
  };

  const getPrimaryImageUrl = () => {
    // Prefer structured image data from services
    if (item?.main_image_data?.item_id && item?.main_image_data?.image_uuid) {
      return `/nfs/images/items/${item.main_image_data.item_id}/${item.main_image_data.image_uuid}.png`;
    }
    // Fallback: direct URL field if present
    if (item?.main_image_url) return item.main_image_url;
    // Another fallback: additional_images[0]
    if (Array.isArray(item?.additional_images) && item.additional_images.length > 0) {
      const img0 = item.additional_images[0];
      if (typeof img0 === 'string') return img0;
      if (img0?.url) return img0.url;
      if (img0?.image_uuid && (item.id || item.item_id)) {
        const iid = item.id || item.item_id;
        return `/nfs/images/items/${iid}/${img0.image_uuid}.png`;
      }
    }
    return null;
  };

  const getPlaceholderImage = () => {
    return 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgdmlld0JveD0iMCAwIDIwMCAyMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIyMDAiIGhlaWdodD0iMjAwIiBmaWxsPSIjRjNGNEY2Ii8+CjxwYXRoIGQ9Ik0xMDAgNzVDMTA2LjA3NSA3NSAxMTEuNzUgNzcuMzczNSAxMTUuOTUgODEuNTVDMTIwLjEyNiA4NS43NSAxMjIuNSA5MS40MjUgMTIyLjUgOTcuNUMxMjIuNSAxMDMuNTc1IDEyMC4xMjYgMTA5LjI1IDExNS45NSAxMTMuNDVDMTExLjc1IDExNy42MjcgMTA2LjA3NSAxMjAgMTAwIDEyMEM5My45MjUgMTIwIDg4LjI1IDExNy42MjcgODQuMDUgMTEzLjQ1Qzc5Ljg3NCAxMDkuMjUgNzcuNSAxMDMuNTc1IDc3LjUgOTcuNUM3Ny41IDkxLjQyNSA3OS44NzQgODUuNzUgODQuMDUgODEuNTVDODguMjUgNzcuMzczNSA5My45MjUgNzUgMTAwIDc1WiIgZmlsbD0iIzlDQTNBRiIvPgo8cGF0aCBkPSJNNjAgMTUwTDE0MCA2MEwxNjAgODBMMTgwIDE1MEg2MFoiIGZpbGw9IiM5Q0EzQUYiLz4KPC9zdmc+';
  };

  const statusClass = (s) => {
    const v = String(s || '').toLowerCase();
    if (v === 'created') return 'status-created';
    if (v === 'awaiting shipment') return 'status-awaiting';
    if (v === 'on the road') return 'status-on-road';
    if (v === 'delivered' || v === 'completed') return 'status-completed';
    if (v === 'cancelled') return 'status-cancelled';
    return 'status-created';
  };

  return (
    <div className="item-card itemcard-component" onClick={handleCardClick}>
      <div className="item-image-container">
        {item.item_status_name && (
          <div className={`floating-status-badge ${statusClass(item.item_status_name)}`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            {String(item.item_status_name).charAt(0).toUpperCase() + String(item.item_status_name).slice(1)}
          </div>
        )}
        {showSavedIcon && (
          <button 
            className={`saved-icon ${isSaved ? 'saved' : ''}`}
            onClick={handleSavedClick}
            disabled={isSaving}
            title={isSaved ? 'Remove from saved' : 'Save item'}
          >
            <svg viewBox="0 0 24 24" fill={isSaved ? "currentColor" : "none"} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
            </svg>
          </button>
        )}
        <img 
          src={getPrimaryImageUrl() || getPlaceholderImage()} 
          alt={item.title || item.name}
          className="item-image"
          onError={(e) => {
            e.target.src = getPlaceholderImage();
          }}
        />
        {showReviewCTA && (
          <button
            className="leave-review-btn"
            onClick={(e) => { e.stopPropagation(); onLeaveReview && onLeaveReview(item); }}
            title="Leave a review"
          >
            ★ Leave Review
          </button>
        )}
        {isEditable && (
          <div className="item-actions">
            <button 
              className="edit-btn"
              onClick={() => onEdit(item)}
              disabled={isDeleting}
            >
              Edit
            </button>
            <button 
              className="delete-btn"
              onClick={() => onDelete(item.id)} // Changed from handleDelete
              disabled={isDeleting}
            >
              {isDeleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        )}
      </div>
      
      <div className="item-content">
        <div className="item-footer">
          <h3 className="item-title" title={item.title || item.name}>{item.title || item.name}</h3>
      {(item.order_price !== undefined || item.price !== undefined) && (
            <div className="item-price">
              {(() => {
                const price = parseFloat((item.order_price ?? item.price) || 0);
                const pct = parseInt(item.discount_percentage || 0);
                if (pct > 0) {
                  const discounted = price * (1 - pct / 100);
                  return (
                    <>
                      <span style={{ textDecoration: 'line-through', color: '#9ca3af', marginRight: 6 }}>
                        ${price.toFixed(2)}
                      </span>
                      <span className="price">${discounted.toFixed(2)}</span>
                    </>
                  );
                }
                return <span className="price">${price.toFixed(2)}</span>;
              })()}
            </div>
          )}
        </div>

        {(item.discount_percentage > 0 || parseFloat(item.shipping_price || 0) === 0) && (
          <div className="item-rating-row">
            {item.discount_percentage > 0 && (
              <span className={`discount-tag discount-${item.discount_percentage}`}>{item.discount_percentage}% Sale!</span>
            )}
            {parseFloat(item.shipping_price || 0) === 0 && (
              <span className="free-shipping-tag">Free Shipping</span>
            )}
          </div>
        )}

        {reviewSummary && reviewSummary.totalReviews > 0 && (
          <div className="item-rating-row">
            <StarRating value={Number(reviewSummary.averageRating) || 0} readOnly size={16} />
            <span className="stars-value">{Number(reviewSummary.averageRating).toFixed(1)}</span>
            <span className="count">({reviewSummary.totalReviews})</span>
          </div>
        )}

        {showQuickAdd && !isEditable && !isStore && (
          <div className="quick-add-section">
            <button 
              className={`quick-add-btn ${isAddingToCart ? 'adding' : ''}`}
              onClick={handleQuickAddToCart}
              disabled={item.stock <= 0 || isAddingToCart}
            >
              {isAddingToCart ? (
                <span className="adding-text">Added!</span>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4m0 0L7 13m0 0l-1.5 7.5h9L16 13M9 19.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zM20.5 19.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" />
                  </svg>
                  <span>Add to Cart</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ItemCard;

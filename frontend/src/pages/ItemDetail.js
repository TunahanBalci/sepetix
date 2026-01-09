import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { itemAPI, storeAPI, cartAPI, reviewAPI, orderAPI } from '../services/api';
import { useToast } from '../components/ToastProvider';
import './ItemDetail.css';
import StarRating from '../components/StarRating';



// Helper function to format category names for display (e.g., 'hygene_and_cleaning' -> 'Hygene and Cleaning')
const formatCategoryName = (name) => {
  if (!name) return '';
  // Words that should not be capitalized unless they are the first word
  const smallWords = new Set(['and', 'or', 'the', 'a', 'an', 'in', 'on', 'of']);
  return name
    .split('_')
    .map(word => smallWords.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};


const ItemDetail = () => {
  const { itemId } = useParams();
  const navigate = useNavigate();
  const { user, isStore } = useAuth();
  const { showSuccess, showError } = useToast();
  
  // State variables
  const [item, setItem] = useState(null);
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [isAddingToCart, setIsAddingToCart] = useState(false);
  const [isBuyingNow, setIsBuyingNow] = useState(false);
  const [reviewSummary, setReviewSummary] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewsHasMore, setReviewsHasMore] = useState(true);

  // Effect to fetch all necessary data when the component mounts or itemId changes
  useEffect(() => {
    fetchItemDetails();
  }, [itemId]);

  const fetchItemDetails = async () => {
    try {
      setLoading(true);
      console.log('Fetching item details for ID:', itemId);
      
      // API response now includes `brand` and a nested `category` object
      const response = await itemAPI.getItem(itemId);
      const itemData = response.item || response;
      setItem(itemData);

      // Set or fetch review summary
      if (itemData?.review_summary && itemData.review_summary.totalReviews > 0) {
        setReviewSummary(itemData.review_summary);
      } else {
        try {
          const summ = await reviewAPI.getItemReviewSummary(itemId);
          const data = summ.data || summ;
          if (data.totalReviews > 0) setReviewSummary({ totalReviews: data.totalReviews, averageRating: data.averageRating });
        } catch (_) {}
      }

      // Fetch store details (public) if we have a store_id
      if (itemData.store_id) {
        await fetchStoreDetails(itemData.store_id);
      }

      setError('');
    } catch (error) {
      console.error('Error fetching item details:', error);
      if (error.response?.status === 404) {
        setError('Item not found');
      } else {
        setError(`Failed to load item details: ${error.response?.data?.error || error.message}`);
      }
    } finally {
      setLoading(false);
    }
  };
  
  // Effect to load reviews when the item ID changes
  useEffect(() => {
    setReviews([]);
    setReviewPage(1);
    setReviewsHasMore(true);
    loadMoreReviews(1);
  }, [itemId]);

  const loadMoreReviews = async (pageToLoad = reviewPage) => {
    if (!reviewsHasMore) return;
    try {
      const resp = await reviewAPI.getReviewsByItem(itemId + '', pageToLoad, 10);
      const data = resp.data || resp;
      const newReviews = data.reviews || [];
      setReviews(prev => [...prev, ...newReviews]);
      setReviewsHasMore(data.pagination?.hasNextPage === true);
      setReviewPage(pageToLoad + 1);
    } catch (e) {
      console.warn("Could not load reviews", e);
    }
  };

  const fetchStoreDetails = async (storeId) => {
    try {
      const response = await storeAPI.getStore(storeId);
      const storeData = response?.name ? response : (response?.store || response);
      setStore(storeData || { id: storeId, name: `Store ${storeId.substring(0, 8)}...` });
    } catch (error) {
      console.warn('Could not fetch store details:', error.message);
      setStore({ id: storeId, name: `Store ${storeId.substring(0, 8)}...` });
    }
  };

  // Helper to construct the full image URL from the data provided by the backend
  const getImageUrl = (imageData) => {
    if (!imageData) return null;
    if (typeof imageData === 'string' && imageData.startsWith('http')) return imageData;
    if (imageData?.item_id && imageData?.image_uuid) {
      return `/nfs/images/items/${imageData.item_id}/${imageData.image_uuid}.png`;
    }
    return imageData?.url || null;
  };
  
  const getPlaceholderImage = () => {
    return 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgdmlld0JveD0iMCAwIDIwMCAyMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIyMDAiIGhlaWdodD0iMjAwIiBmaWxsPSIjRjNGNEY2Ii8+CjxwYXRoIGQ9Ik0xMDAgNzVDMTA2LjA3NSA3NSAxMTEuNzUgNzcuMzczNSAxMTUuOTUgODEuNTVDMTIwLjEyNiA4NS43NSAxMjIuNSA5MS40MjUgMTIyLjUgOTcuNUMxMjIuNSAxMDMuNTc1IDEyMC4xMjYgMTA5LjI1IDExNS45NSAxMTMuNDVDMTExLjc1IDExNy42MjcgMTA2LjA3NSAxMjAgMTAwIDEyMEM5My45MjUgMTIwIDg4LjI1IDExNy42MjcgODQuMDUgMTEzLjQ1Qzc5Ljg3NCAxMDkuMjUgNzcuNSAxMDMuNTc1IDc3LjUgOTcuNUM3Ny41IDkxLjQyNSA3OS44NzQgODUuNzUgODQuMDUgODEuNTVDODguMjUgNzcuMzczNSA5My45MjUgNzUgMTAwIDc1WiIgZmlsbD0iIzlDQTNBRiIvPgo8cGF0aCBkPSJNNjAgMTUwTDE0MCA2MEwxNjAgODBMMTgwIDE1MEg2MFoiIGZpbGw9IiM5Q0EzQUYiLz4KPC9zdmc+';
  };

  // Gathers all images (main and additional) into a single array for easier rendering
  const getAllImages = () => {
    if (!item) return [];
    const images = [];
    if (item.main_image_data) {
      images.push({ url: getImageUrl(item.main_image_data), alt: 'Main image' });
    }
    if (item.additional_images) {
      item.additional_images.forEach((img, index) => {
        const imageUrl = getImageUrl(img.image_data || img);
        if (imageUrl) images.push({ url: imageUrl, alt: `Image ${index + 2}` });
      });
    }
    return images;
  };
  
  const getStockStatus = () => {
    const stockValue = parseInt(item?.stock) || 0;
    if (stockValue <= 0) return { status: 'out', message: 'Out of stock', className: 'out-of-stock' };
    if (stockValue < 10) return { status: 'critical', message: `Only ${stockValue} left in stock!`, className: 'critical-stock' };
    if (stockValue < 20) return { status: 'low', message: 'Low stock', className: 'low-stock' };
    return { status: 'available', message: 'In stock', className: 'in-stock' };
  };

  const handleQuantityChange = (change) => {
    const newQuantity = quantity + change;
    if (newQuantity >= 1 && newQuantity <= Math.min(item?.stock || 0, 10)) {
      setQuantity(newQuantity);
    }
  };

  // Handles adding the item to the user's cart
  const handleAddToCart = async () => {
    if (!user) { navigate('/login'); return; }
    if (isStore) { showError("Store accounts cannot make purchases."); return; }

    setIsAddingToCart(true);
    try {
      await cartAPI.addToCart(user.id, { item_id: itemId, quantity });
      showSuccess(`${quantity} x ${item.title} added to cart!`);
    } catch (err) {
      showError('Failed to add item to cart.');
    } finally {
      setIsAddingToCart(false);
    }
  };
  
  // FIXED: Handles the "Buy Now" action, including shipping costs.
  const handleBuyNow = () => {
    if (!user) { navigate('/login'); return; }
    if (isStore) { showError("Store accounts cannot make purchases."); return; }
     
    setIsBuyingNow(true);

    const price = parseFloat(item.price || 0);
    const discount = parseInt(item.discount_percentage || 0);
    const shippingCost = parseFloat(item.shipping_price || 0);
    const finalPrice = discount > 0 ? price * (1 - discount / 100) : price;
    
    // The payment page expects an array of items, just like the cart.
    const itemForPayment = {
      ...item,
      quantity: quantity,
    };
    
    const itemsSubtotal = finalPrice * quantity;
    const totalShipping = shippingCost * quantity;
    const grandTotal = itemsSubtotal + totalShipping;

    // Navigate to the payment page, passing the item and grand total in the state.
    navigate('/payment', { 
      state: { 
        items: [itemForPayment], 
        subtotal: grandTotal
      } 
    });
  };

  // Render loading state
  if (loading) return <div className="item-detail-container"><div className="loading">Loading item details...</div></div>;
  // Render error state
  if (error || !item) {
      return (
        <div className="item-detail-container">
            <div className="error">{error || 'Item not found'}</div>
            <button onClick={() => navigate(-1)} className="back-btn">Go Back</button>
        </div>
      );
  }

  const images = getAllImages();
  const stockStatus = getStockStatus();
  const price = parseFloat(item.price || 0);
  const discount = parseInt(item.discount_percentage || 0);
  const shippingCost = parseFloat(item.shipping_price || 0);
  const finalPrice = discount > 0 ? price * (1 - discount / 100) : price;

  return (
    <div className="item-detail-container">
      <div className="breadcrumb">
        <button onClick={() => navigate(-1)} className="back-link">← Back</button>
        <span className="breadcrumb-separator">/</span>
        <span>{item.title}</span>
      </div>

      <div className="item-detail-content">
        {/* Left side - Images */}
        <div className="item-images-section">
          <div className="main-image-container">
            {images.length > 0 && images[selectedImageIndex] ? (
              <img src={images[selectedImageIndex].url || getPlaceholderImage()} alt={images[selectedImageIndex].alt} className="main-image" onError={(e) => { e.target.src = getPlaceholderImage(); }} />
            ) : (
              <img src={getPlaceholderImage()} alt="No image available" className="main-image" />
            )}
          </div>
          {images.length > 1 && (
            <div className="image-thumbnails">
              {images.map((image, index) => (
                <button key={index} className={`thumbnail ${selectedImageIndex === index ? 'active' : ''}`} onClick={() => setSelectedImageIndex(index)}>
                  <img src={image.url || getPlaceholderImage()} alt={image.alt} onError={(e) => { e.target.src = getPlaceholderImage(); }} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right side - Item info */}
        <div className="item-info-section">
          <div className="item-header">
            <h1 className="item-title">{item.title}</h1>
            {store && <div className="store-info"><span className="sold-by">Sold by:</span><button className="store-link" onClick={() => navigate(`/store/${store.id}`)}>{store.name}</button></div>}
          </div>

          <div className="price-section">
            <div className="current-price">${finalPrice.toFixed(2)}</div>
            <div className="discount-row">
              {discount > 0 && <span style={{ textDecoration: 'line-through', color: '#9ca3af', marginRight: '8px' }}>${price.toFixed(2)}</span>}
              {discount > 0 && <span className={`discount-tag discount-${discount}`}>{discount}% Sale!</span>}
              {shippingCost === 0 && <span className="free-shipping-tag">Free Shipping</span>}
            </div>
          </div>
          
          {shippingCost > 0 && (
            <div className="shipping-info-section">
              <span className="shipping-price">+ ${shippingCost.toFixed(2)} shipping</span>
            </div>
          )}

          {reviewSummary && reviewSummary.totalReviews > 0 && (
            <div className="rating-section">
              <StarRating value={Number(reviewSummary.averageRating) || 0} readOnly size={18} />
              <span className="stars">{Number(reviewSummary.averageRating).toFixed(1)}</span>
              <span className="count">({reviewSummary.totalReviews})</span>
            </div>
          )}

          <div className="stock-section">
            <div className={`stock-status ${stockStatus.className}`}><span className="stock-icon">●</span>{stockStatus.message}</div>
          </div>

          <div className="purchase-section">
            <div className="quantity-selector">
              <label htmlFor="quantity">Quantity:</label>
              <div className="quantity-controls">
                <button type="button" onClick={() => handleQuantityChange(-1)} disabled={quantity <= 1} className="quantity-btn">-</button>
                <input type="number" id="quantity" value={quantity} min="1" max={Math.min(item.stock, 10)} onChange={(e) => setQuantity(parseInt(e.target.value) || 1)} className="quantity-input" />
                <button type="button" onClick={() => handleQuantityChange(1)} disabled={quantity >= Math.min(item.stock, 10)} className="quantity-btn">+</button>
              </div>
            </div>
            <div className="action-buttons">
              {!isStore && <button className="add-to-cart-btn" onClick={handleAddToCart} disabled={stockStatus.status === 'out' || isAddingToCart}>{isAddingToCart ? 'Adding...' : 'Add to Cart'}</button>}
              {!isStore && <button className="buy-now-btn" onClick={handleBuyNow} disabled={stockStatus.status === 'out' || isBuyingNow}>{isBuyingNow ? 'Processing...' : 'Purchase Now'}</button>}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom section - Description */}
      <div className="item-description-section">
        <div className="section-header"><h2>Description</h2></div>
        <div className="description-content"><p>{item.description}</p></div>
      </div>

      {/* MODIFIED: Product Details Section with Brand and Category */}
      <div className="item-details-section">
        <div className="section-header"><h2>Details</h2></div>
        <div className="details-grid">
          <div className="detail-row">
            <span className="detail-label">Brand:</span>
            <span className="detail-value">{item.brand || 'N/A'}</span>
          </div>
          <div className="detail-row">
            <span className="detail-label">Category:</span>
            <span className="detail-value">{formatCategoryName(item.category?.name) || 'General'}</span>
          </div>
          {item.created_at && <div className="detail-row"><span className="detail-label">Listed:</span><span className="detail-value">{new Date(item.created_at).toLocaleDateString()}</span></div>}
        </div>
      </div>

      {/* Product Properties */}
      {item.properties && item.properties.length > 0 && (
        <div className="item-properties-section">
          <div className="section-header"><h2>Properties</h2></div>
          <div className="properties-grid">
            {item.properties.map((property, index) => (
              <div key={index} className="property-row">
                <span className="property-label">{property.property_name}:</span>
                <span className="property-value">{property.property_value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Reviews Section */}
      <div className="item-details-section">
        <div className="section-header"><h2>Reviews</h2></div>
        {reviews.length === 0 && <div className="description-content">No reviews yet.</div>}
        {reviews.length > 0 && (
          <div className="reviews-list">
            {reviews.map((rev) => (
              <div key={rev.id} className="review-card">
                <div className="review-avatar"><img src="/nfs/images/users/default.png" alt="User" /></div>
                <div className="review-body">
                  <div className="review-header">
                    <span className="review-username">{rev.user_name || 'User'}</span>
                    <span className="review-date">{new Date(rev.created_at).toLocaleDateString()}</span>
                  </div>
                  <div className="review-rating">
                    <StarRating value={Number(rev.rating) || 0} readOnly size={16} />
                    <span className="stars-value">{Number(rev.rating || 0).toFixed(1)}</span>
                  </div>
                  <div className="review-comment">{rev.comment}</div>
                </div>
              </div>
            ))}
            {reviewsHasMore && <div style={{ marginTop: 12 }}><button className="btn btn-secondary" onClick={() => loadMoreReviews(reviewPage)}>Load more</button></div>}
          </div>
        )}
      </div>
  
    </div>
  );
};

export default ItemDetail;
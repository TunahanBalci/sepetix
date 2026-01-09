import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { cartAPI, itemAPI } from '../services/api';
import { useToast } from '../components/ToastProvider';
import './Cart.css';



const Cart = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const [cartItems, setCartItems] = useState([]);
  const [cartLoading, setCartLoading] = useState(true);
  const [error, setError] = useState('');
  
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate('/login');
      return;
    }
    loadCart();
  }, [user, authLoading, navigate]);

  const loadCart = async () => {
    try {
      setCartLoading(true);
      setError('');
      
      const response = await cartAPI.getCart(user.id);
      const data = response.data || response;

      if (data.cart_items && Array.isArray(data.cart_items) && data.cart_items.length > 0) {
        const basicItems = data.cart_items;
        
        const itemDetailPromises = basicItems.map(item => itemAPI.getItem(item.item_id));
        const fullItemDetails = await Promise.all(itemDetailPromises);

        const itemDetailsMap = new Map(fullItemDetails.map(d => [d.item.id, d.item]));
        const enrichedItems = basicItems.map(basicItem => ({
          ...itemDetailsMap.get(basicItem.item_id),
          ...basicItem,
        }));
        
        setCartItems(enrichedItems);
      } else {
        setCartItems([]);
      }
    } catch (err) {
      console.error('Error loading cart:', err);
      setError('Failed to load your cart. Please try again.');
    } finally {
      setCartLoading(false);
    }
  };

  const handleUpdateQuantity = async (itemId, newQuantity) => {
    if (newQuantity < 1) return;
    try {
      await cartAPI.updateCartItem(user.id, itemId, newQuantity);
      setCartItems(prevItems =>
        prevItems.map(item =>
          item.item_id === itemId ? { ...item, quantity: newQuantity } : item
        )
      );
    } catch (err) {
      showError('Failed to update quantity.');
    }
  };

  const handleRemoveItem = async (itemId) => {
    try {
      await cartAPI.removeFromCart(user.id, itemId);
      setCartItems(prevItems => prevItems.filter(item => item.item_id !== itemId));
      showSuccess('Item removed from cart.');
    } catch (err) {
      showError('Failed to remove item.');
    }
  };

  const cartSubtotal = useMemo(() => {
    return cartItems.reduce((total, item) => {
        const price = parseFloat(item.price) || 0;
        const discount = parseFloat(item.discount_percentage) || 0;
        const finalPrice = discount > 0 ? price * (1 - discount / 100) : price;
        return total + finalPrice * item.quantity;
    }, 0);
  }, [cartItems]);
  
  const shippingTotal = useMemo(() => {
    return cartItems.reduce((total, item) => {
      const shipping = parseFloat(item.shipping_price) || 0;
      return total + (shipping * item.quantity);
    }, 0);
  }, [cartItems]);

  const grandTotal = useMemo(() => cartSubtotal + shippingTotal, [cartSubtotal, shippingTotal]);

  const handleCheckout = () => {
    if (cartItems.length === 0) {
      showError("Your cart is empty.");
      return;
    }
    // Navigate to the payment page and pass cart data and the grand total in the state
    navigate('/payment', { 
      state: { 
        items: cartItems, 
        subtotal: grandTotal
      } 
    });
  };

  const getPrimaryImageUrl = (item) => {
    if (item?.main_image_data?.item_id && item?.main_image_data?.image_uuid) {
      return `/nfs/images/items/${item.main_image_data.item_id}/${item.main_image_data.image_uuid}.png`;
    }
    return null;
  };

  const getPlaceholderImage = () => {
    return 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgdmlld0JveD0iMCAwIDIwMCAyMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIyMDAiIGhlaWdodD0iMjAwIiBmaWxsPSIjRjNGNEY2Ii8+CjxwYXRoIGQ9Ik0xMDAgNzVDMTA2LjA3NSA3NSAxMTEuNzUgNzcuMzczNSAxMTUuOTUgODEuNTVDMTIwLjEyNiA4NS43NSAxMjIuNSA5MS40MjUgMTIyLjUgOTcuNUMxMjIuNSAxMDMuNTc1IDEyMC4xMjYgMTA5LjI1IDExNS45NSAxMTMuNDVDMTExLjc1IDExNy42MjcgMTA2LjA3NSAxMjAgMTAwIDEyMEM5My45MjUgMTIwIDg4LjI1IDExNy42MjcgODQuMDUgMTEzLjQ1Qzc5Ljg3NCAxMDkuMjUgNzcuNSAxMDMuNTc1IDc3LjUgOTcuNUM3Ny41IDkxLjQyNSA3OS44NzQgODUuNzUgODQuMDUgODEuNTVDODguMjUgNzcuMzczNSA5My45MjUgNzUgMTAwIDc1WiIgZmlsbD0iIzlDQTNBRiIvPgo8cGF0aCBkPSJNNjAgMTUwTDE0MCA2MEwxNjAgODBMMTgwIDE1MEg2MFoiIGZpbGw9IiM5Q0EzQUYiLz4KPC9zdmc+';
  };

  if (authLoading || cartLoading) {
    return (
      <div className="page-container">
        <div className="loading-container">Loading your cart...</div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>Your Cart</h1>
        <p>Review your items before checking out.</p>
      </div>

      {error && <div className="error-message">{error}</div>}

      {cartItems.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M17 18c-1.11 0-2 .89-2 2a2 2 0 0 0 2 2a2 2 0 0 0 2-2c0-1.11-.89-2-2-2M1 2h3.27l.94 2H20a1 1 0 0 1 1 1c0 .17-.05.34-.12.5l-3.58 6.47c-.34.61-1 1.03-1.75 1.03H8.1l-.9 1.63l-.03.12a.25.25 0 0 0 .25.25H19v2H7a2 2 0 0 1-2-2c0-.35.09-.68.24-1L6 11.59L3 4H1V2m6 16c-1.11 0-2 .89-2 2a2 2 0 0 0 2 2a2 2 0 0 0 2-2c0-1.11-.89-2-2-2Z" /></svg>
          </div>
          <h3>Your cart is empty</h3>
          <p>Looks like you haven't added anything to your cart yet.</p>
          <button className="btn btn-primary" onClick={() => navigate('/')}>
            Start Shopping
          </button>
        </div>
      ) : (
        <div className="cart-content">
          <div className="cart-main">
            <div className="cart-items">
              {cartItems.map(item => {
                const price = parseFloat(item.price) || 0;
                const discount = parseFloat(item.discount_percentage) || 0;
                const shipping = parseFloat(item.shipping_price) || 0;
                const finalPrice = discount > 0 ? price * (1 - discount / 100) : price;

                return (
                  <div key={item.item_id} className="cart-item">
                    <div className="item-image">
                      <img 
                        src={getPrimaryImageUrl(item) || getPlaceholderImage()} 
                        alt={item.title}
                        onError={(e) => { e.target.src = getPlaceholderImage(); }}
                      />
                    </div>
                    <div className="item-details">
                      <h3>{item.title}</h3>
                      <div className="item-price">
                        {discount > 0 ? (
                            <>
                                <span className="original-price">${price.toFixed(2)}</span>
                                <span className="discounted-price">${finalPrice.toFixed(2)}</span>
                            </>
                        ) : (
                            <span>${price.toFixed(2)}</span>
                        )}
                      </div>
                      {shipping > 0 && (
                        <div className="item-shipping-cost">
                          + ${shipping.toFixed(2)} shipping
                        </div>
                      )}
                    </div>
                    <div className="item-quantity">
                      <button className="quantity-btn" onClick={() => handleUpdateQuantity(item.item_id, item.quantity - 1)}>-</button>
                      <span className="quantity">{item.quantity}</span>
                      <button className="quantity-btn" onClick={() => handleUpdateQuantity(item.item_id, item.quantity + 1)}>+</button>
                    </div>
                    <div className="item-total">${(finalPrice * item.quantity).toFixed(2)}</div>
                    <button className="remove-btn" title="Remove item" onClick={() => handleRemoveItem(item.item_id)}>
                      <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z" /></svg>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
          <aside className="cart-summary">
            <h2>Summary</h2>
            <div className="summary-row">
              <span>Subtotal</span>
              <span>${cartSubtotal.toFixed(2)}</span>
            </div>
            <div className="summary-row">
              <span>Shipping</span>
              <span>${shippingTotal.toFixed(2)}</span>
            </div>
            <div className="summary-row total">
              <span>Total</span>
              <span>${grandTotal.toFixed(2)}</span>
            </div>
            <button className="btn btn-primary checkout-btn" onClick={handleCheckout}>
              Proceed to Checkout
            </button>
          </aside>
        </div>
      )}
  
    </div>
  );
};

export default Cart;
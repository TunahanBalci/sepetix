import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ToastProvider';
import { cartAPI } from '../services/api';

import './Payment.css';

const Payment = () => {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [cartItems, setCartItems] = useState([]);
  const [subtotal, setSubtotal] = useState(0); // This is the grand total
  const [itemsSubtotal, setItemsSubtotal] = useState(0);
  const [shippingTotal, setShippingTotal] = useState(0);

  // Form State
  const [cardName, setCardName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [cvc, setCvc] = useState('');
  const [isFlipped, setIsFlipped] = useState(false);
  const [errors, setErrors] = useState({});
  const [isProcessing, setIsProcessing] = useState(false);
  
  useEffect(() => {
    if (!location.state || !location.state.items || location.state.items.length === 0) {
      navigate('/cart');
    } else {
      const items = location.state.items;
      const grandTotal = location.state.subtotal;
      setCartItems(items);
      setSubtotal(grandTotal);

      // Recalculate for display
      const iSubtotal = items.reduce((total, item) => {
        const price = parseFloat(item.price) || 0;
        const discount = parseFloat(item.discount_percentage) || 0;
        const finalPrice = discount > 0 ? price * (1 - discount / 100) : price;
        return total + finalPrice * item.quantity;
      }, 0);

      const sTotal = items.reduce((total, item) => {
        const shipping = parseFloat(item.shipping_price) || 0;
        return total + (shipping * item.quantity);
      }, 0);

      setItemsSubtotal(iSubtotal);
      setShippingTotal(sTotal);
    }
  }, [location.state, navigate]);

  const validateForm = () => {
    const newErrors = {};
    if (!cardName.trim() || !/^[a-zA-Z\s]+$/.test(cardName)) {
      newErrors.cardName = 'A valid cardholder name is required.';
    }
    if (!cardNumber.replace(/\s/g, '') || !/^\d{16}$/.test(cardNumber.replace(/\s/g, ''))) {
      newErrors.cardNumber = 'A valid 16-digit card number is required.';
    }
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiryDate)) {
      newErrors.expiryDate = 'Use MM/YY format.';
    } else {
      const [month, year] = expiryDate.split('/');
      const expiry = new Date(`20${year}`, month - 1);
      const today = new Date();
      if (expiry < new Date(today.getFullYear(), today.getMonth())) {
        newErrors.expiryDate = 'Card has expired.';
      }
    }
    if (!/^\d{3,4}$/.test(cvc)) {
      newErrors.cvc = 'A valid 3 or 4-digit CVC is required.';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };
  
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;
    
    setIsProcessing(true);
    try {
      await cartAPI.checkoutCart(user.id, { items: cartItems, totalPrice: subtotal });
      showSuccess('Payment successful!');
      
      // Navigate to the new success page with state
      navigate('/payment-success', {
        state: {
          items: cartItems,
          subtotal: subtotal
        }
      });

    } catch (err) {
      showError(err.response?.data?.error || 'Payment failed. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  // --- Input Formatters ---
  const formatCardNumber = (value) => {
    return value.replace(/\s/g, '').replace(/(\d{4})/g, '$1 ').trim();
  };
  const formatExpiryDate = (value) => {
    return value.replace(/\//g, '').replace(/(\d{2})/, '$1/').slice(0, 5);
  };

  return (
    <div className="payment-page-container">
      <div className="payment-content">
        <div className="payment-form-section">
          <h1>Payment Details</h1>
          <p>Complete your purchase by providing your payment details.</p>

          {/* Animated Credit Card */}
          <div className="card-container">
            <div className={`card-flipper ${isFlipped ? 'is-flipped' : ''}`}>
              <div className="card-front">
                <div className="card-chip"></div>
                <div className="card-logo">💳</div>
                <div className="card-number">{cardNumber || '#### #### #### ####'}</div>
                <div className="card-footer">
                  <div className="card-holder">
                    <span className="label">Card Holder</span>
                    <span>{cardName.toUpperCase() || 'FULL NAME'}</span>
                  </div>
                  <div className="card-expires">
                    <span className="label">Expires</span>
                    <span>{expiryDate || 'MM/YY'}</span>
                  </div>
                </div>
              </div>
              <div className="card-back">
                <div className="card-stripe"></div>
                <div className="cvc-box">
                  <span className="label">CVC</span>
                  <div className="cvc-value">{cvc}</div>
                </div>
              </div>
            </div>
          </div>
          
          {/* Payment Form */}
          <form onSubmit={handleFormSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="cardNumber">Card Number</label>
              <input 
                type="text" 
                id="cardNumber" 
                value={formatCardNumber(cardNumber)}
                onChange={(e) => setCardNumber(e.target.value.replace(/[^\d\s]/g, ''))}
                maxLength="19"
                className={errors.cardNumber ? 'input-error' : ''}
              />
              {errors.cardNumber && <p className="error-text">{errors.cardNumber}</p>}
            </div>
            <div className="form-group">
              <label htmlFor="cardName">Card Holder</label>
              <input 
                type="text" 
                id="cardName"
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                className={errors.cardName ? 'input-error' : ''}
              />
              {errors.cardName && <p className="error-text">{errors.cardName}</p>}
            </div>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="expiryDate">Expiration Date</label>
                <input 
                  type="text" 
                  id="expiryDate"
                  value={formatExpiryDate(expiryDate)}
                  onChange={(e) => setExpiryDate(e.target.value.replace(/[^\d\/]/g, ''))}
                  placeholder="MM/YY"
                  className={errors.expiryDate ? 'input-error' : ''}
                />
                {errors.expiryDate && <p className="error-text">{errors.expiryDate}</p>}
              </div>
              <div className="form-group">
                <label htmlFor="cvc">CVC</label>
                <input 
                  type="text" 
                  id="cvc"
                  value={cvc}
                  onChange={(e) => setCvc(e.target.value.replace(/\D/g, ''))}
                  maxLength="4"
                  onFocus={() => setIsFlipped(true)}
                  onBlur={() => setIsFlipped(false)}
                  className={errors.cvc ? 'input-error' : ''}
                />
                {errors.cvc && <p className="error-text">{errors.cvc}</p>}
              </div>
            </div>
            <button type="submit" className="btn btn-primary submit-btn" disabled={isProcessing}>
              {isProcessing ? 'Processing...' : `Pay $${subtotal.toFixed(2)}`}
            </button>
          </form>
        </div>
        
        {/* Order Summary Section */}
        <aside className="order-summary-section">
          <h2>Order Summary</h2>
          <div className="summary-items">
            {cartItems.map(item => (
              <div key={item.item_id || item.id} className="summary-item">
                <span className="item-info">{item.title} (x{item.quantity})</span>
                <span className="item-price">${(parseFloat(item.price) * (1 - (parseFloat(item.discount_percentage) || 0) / 100) * item.quantity).toFixed(2)}</span>
              </div>
            ))}
          </div>
          <div className="summary-total">
            <span>Subtotal</span>
            <span>${itemsSubtotal.toFixed(2)}</span>
          </div>
           <div className="summary-total">
            <span>Shipping</span>
            <span>${shippingTotal.toFixed(2)}</span>
          </div>
          <div className="summary-total" style={{borderTop: '1px solid #e5e7eb', paddingTop: '0.75rem', marginTop: '0.75rem', fontWeight: 600}}>
            <span>Total</span>
            <span>${subtotal.toFixed(2)}</span>
          </div>
        </aside>
      </div>

    </div>
  );
};

export default Payment;
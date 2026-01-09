import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import './PaymentSuccess.css'; // We'll create this CSS file next

const PaymentSuccess = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [cartItems, setCartItems] = useState([]);
  const [subtotal, setSubtotal] = useState(0);

  useEffect(() => {
    // Redirect if the user lands here without coming from the payment page
    if (!location.state || !location.state.items || location.state.items.length === 0) {
      navigate('/cart');
    } else {
      setCartItems(location.state.items);
      setSubtotal(location.state.subtotal);
    }
  }, [location.state, navigate]);

  if (!location.state) {
    return null; // Avoid rendering anything while redirecting
  }

  return (
    <div className="payment-page-container">
      <div className="payment-content">
        <div className="success-section">
          <div className="success-icon">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
              <path fillRule="evenodd" d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.06-1.06L10.5 13.19l-1.72-1.72a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.06 0l4.5-4.5z" clipRule="evenodd" />
            </svg>
          </div>
          <h1>Payment Successful!</h1>
          <p>Thank you for your purchase. Your order is being processed and you will receive a confirmation email shortly.</p>
          <button className="btn btn-primary" onClick={() => navigate('/orders')}>
            View My Orders
          </button>
        </div>
        
        <aside className="order-summary-section">
          <h2>Final Receipt</h2>
          <div className="summary-items">
            {cartItems.map(item => (
              <div key={item.item_id} className="summary-item">
                <span className="item-info">{item.title} (x{item.quantity})</span>
                <span className="item-price">${(parseFloat(item.price) * (1 - (parseFloat(item.discount_percentage) || 0) / 100) * item.quantity).toFixed(2)}</span>
              </div>
            ))}
          </div>
          <div className="summary-total">
            <span>Total Paid</span>
            <span>${subtotal.toFixed(2)}</span>
          </div>
        </aside>
      </div>

    </div>
  );
};

export default PaymentSuccess;

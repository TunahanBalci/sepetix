import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { orderAPI } from '../services/api';
import ConfirmationModal from '../components/ConfirmationModal';
import './Orders.css';



const Orders = () => {
  const { user, loading, isStore } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedTab, setSelectedTab] = useState('all');
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(null);

  useEffect(() => {
    if (loading) return;

    if (isStore) {
      navigate('/store-management', { replace: true });
      return;
    }
    
    if (!user) {
      navigate('/login');
      return;
    }

    // TODO: Load orders from order microservice
    loadOrders();
  }, [user, loading, navigate]);

  const loadOrders = async () => {
    try {
      setOrdersLoading(true);
      setError('');
      
      const ordersData = await orderAPI.getUserOrders(user.id);
      setOrders(ordersData.orders || []);
    } catch (error) {
      console.error('Error loading orders:', error);
      setError('Failed to load orders. Please try again.');
    } finally {
      setOrdersLoading(false);
    }
  };

  const getStatusColor = (status) => {
    const s = String(status || '').toLowerCase();
    if (s === 'created') return 'status-created';
    if (s === 'awaiting shipment') return 'status-awaiting';
    if (s === 'on the road') return 'status-on-road';
    if (s === 'delivered' || s === 'completed') return 'status-completed';
    if (s === 'cancelled') return 'status-cancelled';
    return 'status-created';
  };

  const getStatusIcon = (status) => {
    const s = String(status || '').toLowerCase();
    if (s === 'created') {
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      );
    }
    if (s === 'awaiting shipment') {
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      );
    }
    if (s === 'on the road') {
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
        </svg>
      );
    }
    if (s === 'delivered' || s === 'completed') {
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        </svg>
      );
    }
    if (s === 'cancelled') {
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      );
    }
    return null;
  };

  const handleCancelOrder = (orderId) => {
    setSelectedOrderId(orderId);
    setShowCancelConfirm(true);
  };

  const confirmCancelOrder = async () => {
    if (!selectedOrderId) return;

    try {
      await orderAPI.updateOrderStatus(selectedOrderId, 'cancelled');
      setOrders(prevOrders =>
        prevOrders.map(order =>
          order.id === selectedOrderId ? { ...order, status_name: 'cancelled' } : order
        )
      );
    } catch (error) {
      console.error('Error cancelling order:', error);
      setError('Failed to cancel order. Please try again.');
    } finally {
      setShowCancelConfirm(false);
      setSelectedOrderId(null);
    }
  };

  const handleOrderClick = (orderId) => {
    navigate(`/orders/${orderId}`);
  };

  const filterOrders = (orders, filter) => {
    const norm = (s) => String(s || '').toLowerCase();
    switch (filter) {
      case 'created':
        return orders.filter(order => norm(order.status_name) === 'created');
      case 'awaiting_shipment':
        return orders.filter(order => norm(order.status_name) === 'awaiting shipment');
      case 'on_the_road':
        return orders.filter(order => norm(order.status_name) === 'on the road');
      case 'completed':
        return orders.filter(order => ['completed','delivered'].includes(norm(order.status_name)));
      case 'cancelled':
        return orders.filter(order => norm(order.status_name) === 'cancelled');
      default:
        return orders;
    }
  };

  if (loading || ordersLoading) {
    return (
      <div className="page-container">
        <div className="loading-container">Loading orders...</div>
      </div>
    );
  }

  const filteredOrders = filterOrders(orders, selectedTab);

  return (
    <div className="page-container">
      <ConfirmationModal
        isOpen={showCancelConfirm}
        onCancel={() => {
          setShowCancelConfirm(false);
          setSelectedOrderId(null);
        }}
        onConfirm={confirmCancelOrder}
        title="Confirm Order Cancellation"
        message="Are you sure you want to cancel this order? This action cannot be undone."
      />
      <div className="page-header">
        <h1>My Orders</h1>
        <p>Track and manage your orders</p>
      </div>

      {error && <div className="error-message">{error}</div>}

      {/* Order Tabs */}
      <div className="order-tabs">
        <button 
          className={`tab ${selectedTab === 'all' ? 'active' : ''}`}
          onClick={() => setSelectedTab('all')}
        >
          All Orders
        </button>
        <button 
          className={`tab ${selectedTab === 'created' ? 'active' : ''}`}
          onClick={() => setSelectedTab('created')}
        >
          Created
        </button>
        <button 
          className={`tab ${selectedTab === 'awaiting_shipment' ? 'active' : ''}`}
          onClick={() => setSelectedTab('awaiting_shipment')}
        >
          Awaiting Shipment
        </button>
        <button 
          className={`tab ${selectedTab === 'on_the_road' ? 'active' : ''}`}
          onClick={() => setSelectedTab('on_the_road')}
        >
          On the Road
        </button>
        <button 
          className={`tab ${selectedTab === 'completed' ? 'active' : ''}`}
          onClick={() => setSelectedTab('completed')}
        >
          Completed
        </button>
        <button 
          className={`tab ${selectedTab === 'cancelled' ? 'active' : ''}`}
          onClick={() => setSelectedTab('cancelled')}
        >
          Cancelled
        </button>
      </div>

      <div className="orders-content">
        {filteredOrders.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            </div>
            <h3>No orders found</h3>
            <p>You haven't placed any orders yet</p>
            <button 
              className="btn btn-primary"
              onClick={() => navigate('/')}
            >
              Start Shopping
            </button>
          </div>
        ) : (
          <div className="orders-list">
            {filteredOrders.map((order) => (
              <div 
                key={order.id} 
                className="order-card"
                onClick={() => handleOrderClick(order.id)}
              >
                <div className="order-header">
                  <div className="order-info">
                    <h3>Order #{order.code}</h3>
                    <p className="order-date">
                      Placed on {new Date(order.created_at).toLocaleDateString('en-GB')}
                    </p>
                  </div>
          <div className={`order-status ${getStatusColor(order.status_name)}`}>
                    <div className="status-icon">
            {getStatusIcon(order.status_name)}
                    </div>
                    <span className="status-text">{String(order.status_name || '').charAt(0).toUpperCase() + String(order.status_name || '').slice(1)}</span>
                  </div>
                </div>

                {/* Minimal card: remove inline items preview */}

                <div className="order-footer">
                  <div className="order-total">Total: ${parseFloat(order.price || 0).toFixed(2)}</div>
                  <div className="order-actions">
                    <button 
                      className="btn btn-secondary" 
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOrderClick(order.id);
                      }}
                    >
                      View Details
                    </button>
                    <button 
                      className="btn btn-danger" 
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCancelOrder(order.id);
                      }}
                      disabled={['completed', 'cancelled'].includes(String(order.status_name).toLowerCase())}
                    >
                      Cancel Order
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
  
    </div>
  );
};

export default Orders;

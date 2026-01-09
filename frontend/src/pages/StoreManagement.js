// StoreManagement.js

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { itemAPI, orderAPI, authAPI, storeAPI } from '../services/api';
import ItemCard from '../components/ItemCard';
import ItemForm from '../components/ItemForm';
import StoreSettings from '../components/StoreSettings';
import LoadingIndicator from '../components/LoadingIndicator';
import ConfirmationModal from '../components/ConfirmationModal';

import './StoreManagement.css';

const StoreManagement = () => {
  const { user, storeProfile, loading, logout, refreshStoreProfile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  
  const [items, setItems] = useState([]);
  const [allOrders, setAllOrders] = useState([]);
  const [ordersSort, setOrdersSort] = useState('desc'); // 'desc' newest first, 'asc' oldest first
  const [showCompleted, setShowCompleted] = useState(false); // New state for completed orders
  const [showCancelled, setShowCancelled] = useState(false); // New state for cancelled orders
  const [shipmentModal, setShipmentModal] = useState({ open: false, orderId: null, code: '' });
  const [activeTab, setActiveTab] = useState('items');
  const [itemsLoading, setItemsLoading] = useState(true);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [error, setError] = useState('');
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [changePasswordLoading, setChangePasswordLoading] = useState(false);
  const [changePasswordMessage, setChangePasswordMessage] = useState('');
  const [changePasswordForm, setChangePasswordForm] = useState({ currentPassword: '', newPassword: '' });

  const [showChangeEmailModal, setShowChangeEmailModal] = useState(false);
  const [changeEmailLoading, setChangeEmailLoading] = useState(false);
  const [changeEmailMessage, setChangeEmailMessage] = useState('');
  const [changeEmailForm, setChangeEmailForm] = useState({ currentPassword: '', newEmail: '' });

  const [showChangePhoneModal, setShowChangePhoneModal] = useState(false);
  const [changePhoneLoading, setChangePhoneLoading] = useState(false);
  const [changePhoneMessage, setChangePhoneMessage] = useState('');
  const [changePhoneForm, setChangePhoneForm] = useState({ newPhone: '' });
  
  // Item form state
  const [showItemForm, setShowItemForm] = useState(false);
  const [editingItem, setEditingItem] = useState(null);

  // Store settings state
  const [showStoreSettings, setShowStoreSettings] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(null);

  // New state for item deletion confirmation
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState(null);


  useEffect(() => {
    // Don't redirect if still loading authentication
    if (loading) {
      return;
    }
    
    if (!user) {
      navigate('/login');
      return;
    }

    // If user is not a store, redirect to profile
    if (!storeProfile) {
      navigate('/profile');
      return;
    }

    // Load store data
    loadStoreData();

    if (location.state?.openOrdersTab) {
      setActiveTab('orders');
    }
  }, [user, storeProfile, loading, navigate, location.state]);

  const orders = useMemo(() => {
    return allOrders
      .filter(order => {
        const status = String(order.status_name || '').toLowerCase();
        if (!showCompleted && status === 'completed') {
          return false;
        }
        if (!showCancelled && status === 'cancelled') {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (ordersSort === 'desc') {
          return new Date(b.created_at) - new Date(a.created_at);
        } else {
          return new Date(a.created_at) - new Date(b.created_at);
        }
      });
  }, [allOrders, ordersSort, showCompleted, showCancelled]);

  // Load items and orders in parallel, but don't block UI if one fails
  const loadStoreData = async () => {
    const results = await Promise.allSettled([
      loadStoreItems(),
      loadStoreOrders()
    ]);
    const rejected = results.find(r => r.status === 'rejected');
    if (rejected) {
      setError('Failed to load store data');
    }
  };

  const loadStoreItems = async () => {
    try {
      setItemsLoading(true);
      setError('');
      const response = await itemAPI.getItemsByStoreId(storeProfile.id);
      setItems(response.data.items || []);
    } catch (error) {
      console.error('Error loading store items:', error);
      setError('Failed to load store items');
      setItems([]);
    } finally {
      setItemsLoading(false);
    }
  };

  const loadStoreOrders = async () => {
    try {
      setOrdersLoading(true);
      setError('');
      if (!storeProfile?.id) {
        setAllOrders([]);
        return;
      }
      let allFetchedOrders = [];
      let currentPage = 1;
      let hasMorePages = true;
      while (hasMorePages) {
        const response = await orderAPI.getStoreOrders(storeProfile.id, { page: currentPage });
        const data = response.data || response;
        const ordersArr = Array.isArray(data.orders) ? data.orders : [];
        allFetchedOrders = [...allFetchedOrders, ...ordersArr];
        if (data.pagination && data.pagination.currentPage < data.pagination.totalPages) {
          currentPage++;
        } else {
          hasMorePages = false;
        }
      }
      setAllOrders(allFetchedOrders);
    } catch (error) {
      console.error('Error loading store orders:', error);
      setError('Failed to load store orders');
    } finally {
      setOrdersLoading(false);
    }
  };

  const handleCancelOrder = (orderId) => {
    setSelectedOrderId(orderId);
    setShowCancelConfirm(true);
  };

  const confirmCancelOrder = async () => {
    if (!selectedOrderId) return;
    const originalOrders = [...allOrders];
    setAllOrders(prevOrders =>
      prevOrders.map(o =>
        o.id === selectedOrderId ? { ...o, status_name: 'cancelled' } : o
      )
    );
    try {
      await orderAPI.updateOrderStatus(selectedOrderId, 'cancelled');
    } catch (error) {
      console.error('Error cancelling order:', error);
      setError(error.response?.data?.message || 'Failed to cancel order. Please try again.');
      setAllOrders(originalOrders); // Rollback on failure
    } finally {
      setShowCancelConfirm(false);
      setSelectedOrderId(null);
    }
  };

  // Store authentication required management functions
  const handleAddItem = () => {
    setEditingItem(null);
    setShowItemForm(true);
  };

  const handleEditItem = (item) => {
    setEditingItem(item);
    setShowItemForm(true);
  };

  // Updated to show confirmation modal
  const handleDeleteItem = (itemId) => {
    setSelectedItemId(itemId);
    setShowDeleteConfirm(true);
  };

  // New function to handle the actual deletion after confirmation
  const confirmDeleteItem = async () => {
    if (!selectedItemId) return;
    try {
      await itemAPI.deleteItem(selectedItemId);
      setItems(items.filter(item => item.id !== selectedItemId));
      setError('');
    } catch (error) {
      console.error('Error deleting item:', error);
      setError('Failed to delete item');
    } finally {
      setShowDeleteConfirm(false);
      setSelectedItemId(null);
    }
  };


  const handleItemFormSave = async () => {
    setShowItemForm(false);
    setEditingItem(null);
    setTimeout(async () => {
      await loadStoreItems();
    }, 1000);
    setError('');
  };

  const handleItemFormCancel = () => {
    setShowItemForm(false);
    setEditingItem(null);
  };

  const handleStoreSettingsOpen = () => {
    setShowStoreSettings(true);
  };

  const handleStoreSettingsClose = () => {
    setShowStoreSettings(false);
  };

  const handleStoreUpdated = async () => {
    await loadStoreData();
  };


  const handleUpdateStatus = async (orderId, newStatus, newStatusName) => {
    const originalOrders = [...allOrders];

    const orderToUpdate = allOrders.find(o => o.id === orderId);
    if (!orderToUpdate) {
      console.error("Could not find the order to update in the state.");
      setError("An unexpected error occurred. Please refresh the page.");
      return;
    }

    setAllOrders(prevOrders =>
      prevOrders.map(o =>
        o.id === orderId ? { ...o, status_name: newStatusName } : o
      )
    );

    try {
      setError('');
      await orderAPI.updateOrderStatus(orderId, newStatus);
    } catch (error) {
      console.error(`Error updating status to ${newStatusName}:`, error);
      setError(error.response?.data?.message || `Failed to update status. Please try again.`);
      setAllOrders(originalOrders);
    }
  };


  if (loading || !user || !storeProfile) {
    return <LoadingIndicator message="Loading Store..." />;
  }

  const getStoreImageUrl = () => {
    if (storeProfile?.id) {
      return `/nfs/images/stores/${storeProfile.id}.png`;
    }
    return '/nfs/images/stores/default.png';
  };

  const handleStoreImageError = (e) => {
    e.target.src = '/nfs/images/stores/default.png';
  };

  return (
    <div className="store-management-container">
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

      {/* New confirmation modal for deleting items */}
      <ConfirmationModal
        isOpen={showDeleteConfirm}
        onCancel={() => {
          setShowDeleteConfirm(false);
          setSelectedItemId(null);
        }}
        onConfirm={confirmDeleteItem}
        title="Confirm Item Deletion"
        message="Are you sure you want to delete this item? This action is permanent and cannot be undone."
      />

      <div className="store-header">
          <div className="store-image">
            <img 
              src={getStoreImageUrl()} 
              alt="Store" 
              onError={handleStoreImageError}
            />
          </div>
          <div className="store-details">
            <h1>{storeProfile.name}</h1>
            <p><strong>Phone:</strong> {storeProfile.phone || 'Not provided'}</p>
            <p className="store-created">
              Created: {storeProfile.created_at ? new Date(storeProfile.created_at).toLocaleDateString('en-GB') : 'Recently'}
            </p>
          </div>
        <div className="store-actions">
          <button 
            onClick={handleStoreSettingsOpen} 
            className="btn btn-secondary"
          >
            Store Settings
          </button>
          <button 
            onClick={() => { setShowChangePasswordModal(true); setChangePasswordMessage(''); }} 
            className="btn btn-secondary"
          >
            Change Password
          </button>
          <button 
            onClick={() => { setShowChangeEmailModal(true); setChangeEmailMessage(''); }} 
            className="btn btn-secondary"
          >
            Change Email
          </button>
          <button 
            onClick={() => { 
              setShowChangePhoneModal(true); 
              setChangePhoneForm({ newPhone: storeProfile?.phone || '' });
              setChangePhoneMessage('');
            }} 
            className="btn btn-secondary"
          >
            Change Phone
          </button>
        </div>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="store-tabs">
        <button 
          className={`tab ${activeTab === 'items' ? 'active' : ''}`}
          onClick={() => setActiveTab('items')}
        >
          Items ({items.length})
        </button>
        <button 
          className={`tab ${activeTab === 'orders' ? 'active' : ''}`}
          onClick={() => setActiveTab('orders')}
        >
          Orders ({orders.length})
        </button>
      </div>

      <div className="store-content">
        {activeTab === 'items' && (
          <div className="items-section">
            <div className="section-header">
              <h2>Listed Items</h2>
              <button 
                className="btn btn-primary"
                onClick={handleAddItem}
              >
                Add New Item
              </button>
            </div>
            
            {itemsLoading ? (
              <LoadingIndicator message="Loading items..." />
            ) : items.length === 0 ? (
              <div className="empty-state">
                <p>No items found on the platform.</p>
                <p>Click "Add New Item" to create your first item.</p>
              </div>
            ) : (
              <div className="items-grid">
                {items.map(item => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    isEditable={true}
                    onEdit={handleEditItem}
                    onDelete={handleDeleteItem}
                    showQuickAdd={false}
                    showSavedIcon={false}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="orders-section">
            <div className="section-header">
              <h2>Order Management</h2>
            </div>
            <div className="store-mgmt-orders-toolbar">
              <button className={`btn ${ordersSort === 'desc' ? 'active' : ''}`} onClick={() => setOrdersSort('desc')}>Newest first</button>
              <button className={`btn ${ordersSort === 'asc' ? 'active' : ''}`} onClick={() => setOrdersSort('asc')}>Oldest first</button>
              <span className="toolbar-divider"></span>
              <button className={`btn ${showCompleted ? 'active' : ''}`} onClick={() => setShowCompleted(prev => !prev)}>Show Completed</button>
              <button className={`btn ${showCancelled ? 'active' : ''}`} onClick={() => setShowCancelled(prev => !prev)}>Show Cancelled</button>
            </div>
            
            {ordersLoading ? (
              <LoadingIndicator message="Loading orders..." />
            ) : orders.length === 0 ? (
              <div className="empty-state">
                <p>No active orders found for your store.</p>
                <p>Use the filters to show completed or cancelled orders.</p>
              </div>
            ) : (
              <div className="store-mgmt-orders-list">
                {orders.map(order => {
                  const status = String(order.status_name || '').toLowerCase();
                  const statusClassName = `status-${status.replace(/ /g, '-')}`;
                  return (
                    <div key={order.id} className="store-mgmt-order-row">
                      <div className="store-mgmt-order-main">
                        <div className="store-mgmt-order-code">Order #{order.code}</div>
                        <div className="store-mgmt-order-sub">{new Date(order.created_at).toLocaleString()} • ${parseFloat(order.price||0).toFixed(2)}</div>
                      </div>
                      <div className={`store-mgmt-order-status ${statusClassName}`}>{status}</div>
                      <div className="store-mgmt-order-actions">
                        {status === 'created' && (
                          <button className="btn" onClick={() => handleUpdateStatus(order.id, 'awaiting_shipment', 'awaiting shipment')}>
                            Mark as Awaiting Shipment
                          </button>
                        )}
                        {status === 'awaiting shipment' && (
                          <>
                            <button className="btn" onClick={()=> setShipmentModal({ open: true, orderId: order.id, code: order.shipment_code || '' })}>
                              Enter Shipment Details
                            </button>
                            <button className="btn" onClick={() => handleUpdateStatus(order.id, 'on_the_road', 'on the road')}>
                              Mark as On The Road
                            </button>
                          </>
                        )}
                        {status === 'on the road' && (
                          <>
                            <button className="btn" onClick={()=> setShipmentModal({ open: true, orderId: order.id, code: order.shipment_code || '' })}>
                              Edit Shipment Details
                            </button>
                            <button className="btn" onClick={() => handleUpdateStatus(order.id, 'completed', 'completed')}>
                              Mark as Completed
                            </button>
                          </>
                        )}
                        {status !== 'cancelled' && status !== 'completed' && (
                          <button className="btn btn-danger" onClick={() => handleCancelOrder(order.id)} disabled={['completed', 'cancelled'].includes(status)}>
                            Cancel Order
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <ItemForm
        item={editingItem}
        isOpen={showItemForm}
        onSave={handleItemFormSave}
        onCancel={handleItemFormCancel}
      />

      <StoreSettings
        isOpen={showStoreSettings}
        onClose={handleStoreSettingsClose}
        onStoreUpdated={handleStoreUpdated}
      />

      {showChangePasswordModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h3>Change Password</h3>
              <button 
                onClick={() => setShowChangePasswordModal(false)}
                className="modal-close"
              >
                ×
              </button>
            </div>
            <div className="modal-content">
              <div className="form-group">
                <label htmlFor="currentPasswordStore">Current Password</label>
                <input
                  type="password"
                  id="currentPasswordStore"
                  value={changePasswordForm.currentPassword}
                  onChange={(e)=> setChangePasswordForm({ ...changePasswordForm, currentPassword: e.target.value })}
                  placeholder="Enter current password"
                />
              </div>
              <div className="form-group">
                <label htmlFor="newPasswordStore">New Password</label>
                <input
                  type="password"
                  id="newPasswordStore"
                  value={changePasswordForm.newPassword}
                  onChange={(e)=> setChangePasswordForm({ ...changePasswordForm, newPassword: e.target.value })}
                  placeholder="Enter new password"
                />
              </div>
              {changePasswordMessage && (
                <div className="success-message">{changePasswordMessage}</div>
              )}
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-primary"
                disabled={changePasswordLoading}
                onClick={async () => {
                  try {
                    setChangePasswordLoading(true);
                    setChangePasswordMessage('');
                    await authAPI.changePassword(changePasswordForm.currentPassword, changePasswordForm.newPassword);
                    setChangePasswordMessage('Password changed successfully');
                  } catch (e) {
                    setChangePasswordMessage(e.response?.data?.message || 'Failed to change password. Please try again.');
                  } finally {
                    setChangePasswordLoading(false);
                  }
                }}
              >
                {changePasswordLoading ? 'Saving...' : 'Save New Password'}
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => setShowChangePasswordModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showChangeEmailModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h3>Change Email</h3>
              <button 
                onClick={() => setShowChangeEmailModal(false)}
                className="modal-close"
              >
                ×
              </button>
            </div>
            <div className="modal-content">
              <div className="form-group">
                <label htmlFor="currentPasswordEmailStore">Current Password</label>
                <input
                  type="password"
                  id="currentPasswordEmailStore"
                  value={changeEmailForm.currentPassword}
                  onChange={(e)=> setChangeEmailForm({ ...changeEmailForm, currentPassword: e.target.value })}
                  placeholder="Enter current password"
                />
              </div>
              <div className="form-group">
                <label htmlFor="newEmailStore">New Email</label>
                <input
                  type="email"
                  id="newEmailStore"
                  value={changeEmailForm.newEmail}
                  onChange={(e)=> setChangeEmailForm({ ...changeEmailForm, newEmail: e.target.value })}
                  placeholder="Enter new email"
                />
              </div>
              {changeEmailMessage && (
                <div className="success-message">{changeEmailMessage}</div>
              )}
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-primary"
                disabled={changeEmailLoading}
                onClick={async () => {
                  try {
                    setChangeEmailLoading(true);
                    setChangeEmailMessage('');
                    await authAPI.changeEmail(changeEmailForm.currentPassword, changeEmailForm.newEmail);
                    setChangeEmailMessage('Email changed successfully');
                  } catch (e) {
                    setChangeEmailMessage(e.response?.data?.message || 'Failed to change email. Please try again.');
                  } finally {
                    setChangeEmailLoading(false);
                  }
                }}
              >
                {changeEmailLoading ? 'Saving...' : 'Save New Email'}
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => setShowChangeEmailModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showChangePhoneModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h3>Change Phone Number</h3>
              <button 
                onClick={() => setShowChangePhoneModal(false)}
                className="modal-close"
              >
                ×
              </button>
            </div>
            <div className="modal-content">
              <div className="form-group">
                <label htmlFor="newPhoneStore">New Phone Number</label>
                <input
                  type="tel"
                  id="newPhoneStore"
                  value={changePhoneForm.newPhone}
                  onChange={(e)=> setChangePhoneForm({ newPhone: e.target.value })}
                  placeholder="Enter new phone number"
                />
              </div>
              {changePhoneMessage && (
                <div className={changePhoneMessage.includes('success') ? "success-message" : "error-message"}>
                  {changePhoneMessage}
                </div>
              )}
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-primary"
                disabled={changePhoneLoading}
                onClick={async () => {
                  try {
                    setChangePhoneLoading(true);
                    setChangePhoneMessage('');
                    await storeAPI.updateStore(storeProfile.id, { 
                      name: storeProfile.name, 
                      phone: changePhoneForm.newPhone 
                    });
                    setChangePhoneMessage('Phone number changed successfully');
                    await refreshStoreProfile();
                    setTimeout(() => setShowChangePhoneModal(false), 1500);
                  } catch (e) {
                    setChangePhoneMessage(e.response?.data?.message || 'Failed to change phone number. Please try again.');
                  } finally {
                    setChangePhoneLoading(false);
                  }
                }}
              >
                {changePhoneLoading ? 'Saving...' : 'Save New Phone'}
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => setShowChangePhoneModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}


      {shipmentModal.open && (
        <div className="shipment-modal-overlay" onClick={()=> setShipmentModal({ open:false, orderId:null, code:'' })}>
          <div className="shipment-modal" onClick={(e)=> e.stopPropagation()}>
            <h3>Shipment Details</h3>
            <div className="form-group">
              <label htmlFor="shipment_code">Shipment Code</label>
              <input id="shipment_code" value={shipmentModal.code} onChange={(e)=> setShipmentModal(s=>({ ...s, code: e.target.value }))} placeholder="Enter shipment code" />
            </div>
            <div className="actions">
              <button className="btn" onClick={()=> setShipmentModal({ open:false, orderId:null, code:'' })}>Cancel</button>
              <button className="btn btn-primary" onClick={async ()=>{
                try {
                  setError('');
                  const orderToUpdate = allOrders.find(o => o.id === shipmentModal.orderId);
                  if (!orderToUpdate) {
                    setError('Could not find the order to update.');
                    return;
                  }
                  
                  // **FIXED**: The backend requires the status field, so we must provide it.
                  // We get the current status from the order object and convert it to the slug format.
                  const currentStatusSlug = orderToUpdate.status_name.toLowerCase().replace(/ /g, '_');
                  
                  // We use the existing updateOrderShipment function and pass the current status as the third argument.
                  await orderAPI.updateOrderShipment(shipmentModal.orderId, shipmentModal.code, currentStatusSlug);
                  
                  // Optimistically update the local state with the new shipment code
                  setAllOrders(prev => prev.map(o => 
                    o.id === shipmentModal.orderId 
                    ? { ...o, shipment_code: shipmentModal.code } 
                    : o
                  ));
                  
                  setShipmentModal({ open: false, orderId: null, code: '' });
                } catch (err) {
                  setError(err.response?.data?.message || 'Failed to save shipment details.');
                }
              }}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StoreManagement;
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { orderAPI, reviewAPI, itemAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import './OrderDetails.css';
import ItemCard from '../components/ItemCard';
import ReviewFormModal from '../components/ReviewFormModal';



// Mock shipment data
const shipmentStories = [
    {
        estimatedDelivery: 'August 30, 2025',
        stages: [
            { location: 'Los Angeles, CA', status: 'Package departed from warehouse', date: 'Aug 24, 2025', isCompleted: true },
            { location: 'Phoenix, AZ', status: 'Arrived at distribution center', date: 'Aug 25, 2025', isCompleted: true },
            { location: 'Dallas, TX', status: 'In transit to next facility', date: 'Aug 27, 2025', isCompleted: false },
            { location: 'Your City', status: 'Out for delivery', date: 'Aug 30, 2025', isCompleted: false },
        ],
    },
    {
        estimatedDelivery: 'September 2, 2025',
        stages: [
            { location: 'New York, NY', status: 'Order processed', date: 'Aug 24, 2025', isCompleted: true },
            { location: 'Philadelphia, PA', status: 'Arrived at sorting facility', date: 'Aug 26, 2025', isCompleted: true },
            { location: 'Pittsburgh, PA', status: 'Departed from sorting facility', date: 'Aug 27, 2025', isCompleted: false },
            { location: 'Your City', status: 'Scheduled for delivery', date: 'Sep 2, 2025', isCompleted: false },
        ],
    },
    {
        estimatedDelivery: 'August 29, 2025',
        stages: [
            { location: 'Chicago, IL', status: 'Shipment created', date: 'Aug 23, 2025', isCompleted: true },
            { location: 'St. Louis, MO', status: 'Package received by carrier', date: 'Aug 24, 2025', isCompleted: true },
            { location: 'Kansas City, MO', status: 'In transit', date: 'Aug 26, 2025', isCompleted: true },
            { location: 'Your City', status: 'Delivery pending', date: 'Aug 29, 2025', isCompleted: false },
        ],
    },
    {
        estimatedDelivery: 'September 1, 2025',
        stages: [
            { location: 'Seattle, WA', status: 'Ready for pickup', date: 'Aug 25, 2025', isCompleted: true },
            { location: 'Portland, OR', status: 'Departed from origin facility', date: 'Aug 26, 2025', isCompleted: true },
            { location: 'Boise, ID', status: 'Arrived at hub', date: 'Aug 28, 2025', isCompleted: false },
            { location: 'Your City', status: 'Final delivery leg', date: 'Sep 1, 2025', isCompleted: false },
        ],
    },
    {
        estimatedDelivery: 'August 31, 2025',
        stages: [
            { location: 'Miami, FL', status: 'Information received', date: 'Aug 24, 2025', isCompleted: true },
            { location: 'Atlanta, GA', status: 'In transit to distribution center', date: 'Aug 26, 2025', isCompleted: true },
            { location: 'Nashville, TN', status: 'Processing at destination', date: 'Aug 28, 2025', isCompleted: false },
            { location: 'Your City', status: 'Expected delivery today', date: 'Aug 31, 2025', isCompleted: false },
        ],
    }
];


const TruckIcon = () => (

  <svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" fill="#67C090" class="bi bi-truck" viewBox="0 0 16 16"> <path d="M0 3.5A1.5 1.5 0 0 1 1.5 2h9A1.5 1.5 0 0 1 12 3.5V5h1.02a1.5 1.5 0 0 1 1.17.563l1.481 1.85a1.5 1.5 0 0 1 .329.938V10.5a1.5 1.5 0 0 1-1.5 1.5H14a2 2 0 1 1-4 0H5a2 2 0 1 1-3.998-.085A1.5 1.5 0 0 1 0 10.5zm1.294 7.456A2 2 0 0 1 4.732 11h5.536a2 2 0 0 1 .732-.732V3.5a.5.5 0 0 0-.5-.5h-9a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .294.456M12 10a2 2 0 0 1 1.732 1h.768a.5.5 0 0 0 .5-.5V8.35a.5.5 0 0 0-.11-.312l-1.48-1.85A.5.5 0 0 0 13.02 6H12zm-9 1a1 1 0 1 0 0 2 1 1 0 0 0 0-2m9 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2"/></svg> 
);

const ShipmentTracker = ({ shipment }) => {
    if (!shipment) return null;

    const completedStages = shipment.stages.filter(s => s.isCompleted).length;
    const progressPercentage = (completedStages / shipment.stages.length) * 100;

    return (
        <div className="shipment-tracker-card">
            <h2 className="shipment-title">Track Your Shipment</h2>
            <p className="estimated-delivery">Estimated Delivery: <strong>{shipment.estimatedDelivery}</strong></p>

            <div className="truck-animation-container">
                <div className="road">
                    <div className="truck-wrapper" style={{'--progress-percent': `${progressPercentage}%`}}>
                        <TruckIcon />
                    </div>
                </div>
            </div>

            <div className="timeline-container">
                {shipment.stages.map((stage, index) => (
                    <div key={index} className={`timeline-item ${stage.isCompleted ? 'completed' : ''}`}>
                        <div className="timeline-icon">
                            {stage.isCompleted ? (
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
                                    <path d="M12.736 3.97a.733.733 0 0 1 1.047 0c.286.289.29.756.01 1.05L7.88 12.01a.733.733 0 0 1-1.065.02L3.217 8.384a.757.757 0 0 1 0-1.06.733.733 0 0 1 1.047 0l3.052 3.093 5.4-6.425a.247.247 0 0 1 .02-.022Z"/>
                                </svg>
                            ) : (
                                <div className="dot"></div>
                            )}
                        </div>
                        <div className="timeline-content">
                            <p className="timeline-status">{stage.status}</p>
                            <p className="timeline-location">{stage.location}</p>
                            <p className="timeline-date">{stage.date}</p>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};


const OrderDetails = () => {
    const { orderId } = useParams();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [order, setOrder] = useState(null);
    const { user } = useAuth();
    const [userReviews, setUserReviews] = useState([]);
    const [showReviewModal, setShowReviewModal] = useState(false);
    const [selectedItemId, setSelectedItemId] = useState(null);
    const [shipmentInfo, setShipmentInfo] = useState(null);

    useEffect(() => {
        let isMounted = true;
        const fetchOrderData = async () => {
            try {
                setLoading(true);
                setError('');
                const orderData = await orderAPI.getOrder(orderId);
                const basicOrder = orderData.order;

                if (!basicOrder || !isMounted) return;

                const itemDetailPromises = basicOrder.items.map(item => itemAPI.getItem(item.item_id));
                const reviewPromise = user?.id ? reviewAPI.getReviewsByUser(user.id) : Promise.resolve(null);
                
                const [itemDetails, reviewsResp] = await Promise.all([
                    Promise.all(itemDetailPromises),
                    reviewPromise
                ]);

                if (!isMounted) return;

                const itemDetailsMap = new Map(itemDetails.map(d => [d.item.id, d.item]));
                const enrichedItems = basicOrder.items.map(basicItem => ({
                    ...basicItem,
                    ...itemDetailsMap.get(basicItem.item_id),
                }));
                
                const enrichedOrder = { ...basicOrder, items: enrichedItems };

                setOrder(enrichedOrder);
                const reviews = reviewsResp?.data?.reviews || reviewsResp?.reviews || [];
                setUserReviews(reviews);

                // If order is on the road, pick a random shipment story
                if (enrichedOrder.status_name?.toLowerCase() === 'on the road') {
                    const randomStory = shipmentStories[Math.floor(Math.random() * shipmentStories.length)];
                    setShipmentInfo(randomStory);
                }

            } catch (e) {
                console.error('Failed to load order details', e);
                if (isMounted) setError('Failed to load order details');
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        fetchOrderData();

        return () => { isMounted = false; };
    }, [orderId, user?.id]);

    if (loading) return <div className="page-container"><div className="loading-container">Loading order...</div></div>;
    if (error) return <div className="page-container"><div className="error-message">{error}</div></div>;
    if (!order) return null;

    const status = order.status_name;
    const isOrderOnTheRoad = status?.toLowerCase() === 'on the road';

    const getStatusClass = (s) => {
        const v = String(s || '').toLowerCase();
        if (v === 'created') return 'status-created';
        if (v === 'awaiting shipment') return 'status-awaiting';
        if (v === 'on the road') return 'status-on-road';
        if (v === 'delivered' || v === 'completed') return 'status-completed';
        if (v === 'cancelled') return 'status-cancelled';
        return 'status-created';
    };

    const price = parseFloat(order.price || 0);
    const createdAt = new Date(order.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

    return (
        <div className="page-container order-details-page">
            <div className="page-header">
                <button className="btn btn-secondary btn-back" onClick={() => navigate(-1)}>
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 16 16">
                        <path fillRule="evenodd" d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z"/>
                    </svg>
                    Back to Orders
                </button>
                <div className="header-title">
                    <h1>Order #{order.code}</h1>
                    <p>Placed on {createdAt}</p>
                </div>
            </div>

            <div className="details-layout">
                <div className="orderdetails-main-content">
                    {isOrderOnTheRoad && <ShipmentTracker shipment={shipmentInfo} />}
                    
                    <div className="order-items-card">
                        <h2>Order Items ({order.items?.length})</h2>
                        <div className="order-items-grid">
                            {order.items?.map((item) => (
                                <div key={item.id || item.item_id} className="order-item-wrapper">
                                    <ItemCard 
                                        item={item} 
                                        showSavedIcon={false} 
                                        showQuickAdd={false}
                                        showReviewCTA={
                                            !!user &&
                                            order.status_name?.toLowerCase() === 'completed' &&
                                            !userReviews.some(r => r.item_id === (item.id || item.item_id))
                                        }
                                        onLeaveReview={() => { setSelectedItemId(item.id || item.item_id); setShowReviewModal(true); }}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
                <div className="sidebar">
                    <div className="order-summary-card">
                        <h3>Order Summary</h3>
                        <div className="summary-row">
                            <span>Status:</span>
                            <span className={`order-status-badge ${getStatusClass(status)}`}>
                                {status?.charAt(0).toUpperCase() + status?.slice(1)}
                            </span>
                        </div>
                        <div className="summary-row">
                            <span>Items:</span>
                            <span>{order.items?.length}</span>
                        </div>
                        <div className="summary-row total">
                            <span>Total:</span>
                            <span className="price">${price.toFixed(2)}</span>
                        </div>
                    </div>
                </div>
            </div>

            {showReviewModal && (
                <ReviewFormModal
                    itemId={selectedItemId}
                    onClose={() => setShowReviewModal(false)}
                    onSubmitted={() => {
                        if (user?.id) {
                            reviewAPI.getReviewsByUser(user.id).then((resp) => {
                                const reviews = resp.data?.reviews || resp.reviews || [];
                                setUserReviews(reviews);
                            }).catch(() => {});
                        }
                    }}
                />
            )}
            
        </div>
    );
};

export default OrderDetails;

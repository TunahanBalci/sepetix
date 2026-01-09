import React from 'react';
import { Link } from 'react-router-dom';
import './StoreCard.css';

// A simple calendar icon for visual flair
const CalendarIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
    <line x1="16" y1="2" x2="16" y2="6"></line>
    <line x1="8" y1="2" x2="8" y2="6"></line>
    <line x1="3" y1="10" x2="21" y2="10"></line>
  </svg>
);

const StoreCard = ({ store }) => {
  // Fallback image in case of an error
  const addDefaultSrc = (e) => {
    e.target.src = '/nfs/images/stores/default.png';
  };

  // Use the year for a cleaner date display
  const sinceYear = new Date(store.created_at).getFullYear();

  return (
    <Link to={`/store/${store.id}`} className="store-card">
      {/* The image now takes the full width of the card's top area */}
      <div className="store-card-image-wrapper">
        <img
          src={store.image_url || `/nfs/images/stores/${store.id}.png`}
          alt={store.name}
          onError={addDefaultSrc}
          className="store-card-image"
          loading="lazy"
        />
      </div>

      {/* Content is cleanly separated from the image */}
      <div className="store-card-content">
        <div className="store-card-info">
          <h3 className="store-card-name">{store.name}</h3>
          {store.description && (
            <p className="store-card-description">{store.description}</p>
          )}
        </div>

        {/* A dedicated footer for metadata */}
        <div className="store-card-footer">
          <span className="store-card-date">
            <CalendarIcon />
            Since {sinceYear}
          </span>
        </div>
      </div>
    </Link>
  );
};

export default StoreCard;
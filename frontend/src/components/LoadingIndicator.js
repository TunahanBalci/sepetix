import React from 'react';
import './LoadingIndicator.css';

const LoadingIndicator = ({ message = 'Loading...' }) => {
  return (
    <div className="loading-indicator-overlay">
      <div className="loading-indicator-container">
        <div className="spinner"></div>
        <p>{message}</p>
      </div>
    </div>
  );
};

export default LoadingIndicator;
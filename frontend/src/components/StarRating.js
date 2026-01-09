import React, { useState } from 'react';
import './StarRating.css';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

const Star = ({ filled, onClick, onMouseEnter, size = 24 }) => (
  <button
    type="button"
    className={`star ${filled ? 'filled' : ''}`}
    onClick={onClick}
    onMouseEnter={onMouseEnter}
    aria-label={filled ? 'Filled star' : 'Empty star'}
    style={{ width: size, height: size }}
  >
    <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.286 3.967a1 1 0 00.95.69h4.173c.969 0 1.371 1.24.588 1.81l-3.378 2.455a1 1 0 00-.364 1.118l1.287 3.966c.3.922-.755 1.688-1.54 1.118l-3.379-2.455a1 1 0 00-1.176 0l-3.379 2.455c-.784.57-1.838-.196-1.539-1.118l1.287-3.966a1 1 0 00-.364-1.118L2.05 9.394c-.783-.57-.38-1.81.588-1.81h4.173a1 1 0 00.95-.69l1.287-3.967z" />
    </svg>
  </button>
);

const StarRating = ({ value = 0, onChange, readOnly = false, size = 24, showValue = false, max = 5 }) => {
  const [hover, setHover] = useState(null);
  const current = clamp(hover ?? value, 0, max);

  const handleClick = (idx) => {
    if (readOnly || !onChange) return;
    // Toggle to 0 if clicking same value again
    const next = value === idx ? 0 : idx;
    onChange(next);
  };

  return (
    <div className="star-rating" onMouseLeave={() => setHover(null)}>
      {[...Array(max)].map((_, i) => {
        const idx = i + 1;
        const filled = idx <= current;
        return (
          <Star
            key={idx}
            filled={filled}
            size={size}
            onClick={() => handleClick(idx)}
            onMouseEnter={() => !readOnly && setHover(idx)}
          />
        );
      })}
      {showValue && (
        <span className="star-value">{current}/{max}</span>
      )}
    </div>
  );
};

export default StarRating;



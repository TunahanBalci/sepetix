import React, { useState } from 'react';
import { reviewAPI } from '../services/api';
import StarRating from './StarRating';
import './ReviewFormModal.css';

const ReviewFormModal = ({ itemId, onClose, onSubmitted }) => {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!itemId) return;
    try {
      setSubmitting(true);
      setError('');
      const resp = await reviewAPI.createReview({ rating, comment: comment.trim(), item_id: itemId });
      if (onSubmitted) onSubmitted(resp.review || resp.data?.review || { item_id: itemId, rating, comment });
      onClose();
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Failed to submit review';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="review-modal-overlay" onClick={onClose}>
      <div className="review-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Leave a Review</h2>
          <button className="close-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        <form className="review-form" onSubmit={handleSubmit}>
          {error && <div className="error-banner">{error}</div>}
          <div className="rating-row">
            <label>Rating</label>
            <StarRating value={rating} onChange={setRating} showValue />
          </div>
          <div className="comment-row">
            <label>Comment</label>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share your experience..."
              rows={5}
              maxLength={500}
              required
            />
            <div className="char-counter">{comment.length}/500</div>
          </div>
          <div className="actions">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={submitting || rating < 0 || rating > 5 || comment.trim().length === 0}>
              {submitting ? 'Submitting...' : 'Submit Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ReviewFormModal;



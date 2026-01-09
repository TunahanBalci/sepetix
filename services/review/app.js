const express = require('express');
const { Pool } = require('pg');
const { validate: isUuid } = require('uuid');
const ReviewKafkaService = require('./kafka-service');

const app = express();
app.use(express.json());

// Initialize Kafka service (kafkajs only)
let reviewKafkaService;
try {
  reviewKafkaService = new ReviewKafkaService();
  reviewKafkaService.initialize().catch(error => {
    console.error('Failed to initialize Kafka service:', error);
  });
} catch (error) {
  console.error('Failed to create Kafka service:', error);
}

// DB CONNECTION POOL
const createPool = (config) => {
  return new Pool(config || {
    user: process.env.PG_USER,
    host: process.env.PG_HOST,
    database: process.env.PG_DATABASE,
    password: process.env.PG_PASSWORD,
    port: process.env.PG_PORT,
  });
};

let pool = createPool();

const setPool = (newPool) => {
  pool = newPool;
};

// HEALTH CHECK
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// GET ALL REVIEWS BY USER ID 
const getUserReviews = async (req, res) => {
  const userId = req.query.userId || req.body.userId;
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  const offset = (page - 1) * limit;

  if (!isUuid(userId)) {
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (limit > 100) {
    return res.status(400).json({ error: 'Limit cannot exceed 100 reviews' });
  }

  try {
    const result = await pool.query(
      `SELECT id, rating, comment, user_id, item_id, created_at 
       FROM reviews 
       WHERE user_id = $1 
       ORDER BY created_at DESC 
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );

    const countResult = await pool.query(
      'SELECT COUNT(*) FROM reviews WHERE user_id = $1',
      [userId]
    );
    const totalReviews = parseInt(countResult.rows[0].count, 10);
    const totalPages = Math.ceil(totalReviews / limit);

    res.status(200).json({
      reviews: result.rows,
      pagination: {
        currentPage: page,
        totalPages,
        totalReviews,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1
      }
    });
  } catch (err) {
    console.error('GET USER REVIEWS ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
};
app.get('/user/', getUserReviews);
app.get('/user', getUserReviews);

// GET ALL REVIEWS BY ITEM ID
const getItemReviews = async (req, res) => {
  const itemId = req.query.itemId || req.body.itemId;
  const page = parseInt(req.query.page) || 1;
  const limit = Math.min(parseInt(req.query.limit) || 10, 50);
  const offset = (page - 1) * limit;
  const sort = req.query.sort || 'newest'; 

  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  if (limit > 100) {
    return res.status(400).json({ error: 'Limit cannot exceed 100 reviews' });
  }

  try {
    let orderBy = 'ORDER BY created_at DESC';
    
    switch (sort) {
      case 'oldest':
        orderBy = 'ORDER BY created_at ASC';
        break;
      case 'rating_high':
        orderBy = 'ORDER BY rating DESC, created_at DESC';
        break;
      case 'rating_low':
        orderBy = 'ORDER BY rating ASC, created_at DESC';
        break;
      case 'newest':
      default:
        orderBy = 'ORDER BY created_at DESC';
        break;
    }

    const result = await pool.query(
      `SELECT id, rating, comment, user_id, item_id, created_at 
       FROM reviews 
       WHERE item_id = $1 
       ${orderBy}
       LIMIT $2 OFFSET $3`,
      [itemId, limit, offset]
    );

    const countResult = await pool.query(
      'SELECT COUNT(*) FROM reviews WHERE item_id = $1',
      [itemId]
    );
    const totalReviews = parseInt(countResult.rows[0].count, 10);
    const totalPages = Math.ceil(totalReviews / limit);

    const avgResult = await pool.query(
      'SELECT AVG(rating)::numeric(3,2) as average_rating FROM reviews WHERE item_id = $1',
      [itemId]
    );
    const averageRating = avgResult.rows[0].average_rating;

    // Get rating distribution for analytics
    const distributionResult = await pool.query(
      `SELECT rating, COUNT(*) as count 
       FROM reviews 
       WHERE item_id = $1 
       GROUP BY rating 
       ORDER BY rating`,
      [itemId]
    );

    const ratingDistribution = {};
    distributionResult.rows.forEach(row => {
      ratingDistribution[row.rating] = parseInt(row.count);
    });

    // Publish item rating analytics to Kafka
    if (reviewKafkaService && totalReviews > 0) {
      reviewKafkaService.publishItemRatingUpdated(itemId, {
        averageRating: averageRating ? parseFloat(averageRating) : null,
        totalReviews: totalReviews,
        ratingDistribution: ratingDistribution
      }).catch(error => {
        console.error('Failed to publish item rating updated event:', error);
      });
    }

    // Resolve reviewer names via Kafka user service quickly
    let reviews = result.rows;
    try {
      if (reviewKafkaService && typeof reviewKafkaService.requestUserProfiles === 'function') {
        const userIds = Array.from(new Set(reviews.map(r => r.user_id)));
        const profiles = await reviewKafkaService.requestUserProfiles(userIds, 800);
        const map = new Map((profiles || []).map(u => [u.id, u.name]));
        reviews = reviews.map(r => ({ ...r, user_name: map.get(r.user_id) || 'User' }));
      }
    } catch (_) {}

    res.status(200).json({
      reviews,
      averageRating: averageRating ? parseFloat(averageRating) : null,
      pagination: {
        currentPage: page,
        totalPages,
        totalReviews,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1
      }
    });
  } catch (err) {
    console.error('GET ITEM REVIEWS ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
};
app.get('/item/', getItemReviews);
app.get('/item', getItemReviews);

// GET REVIEW SUMMARY BY ITEM ID (public)
app.get('/summary', async (req, res) => {
  const itemId = req.query.itemId || req.query.item_id;
  if (!isUuid(itemId)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }
  try {
    const countResult = await pool.query(
      'SELECT COUNT(*)::int AS total FROM reviews WHERE item_id = $1',
      [itemId]
    );
    const totalReviews = countResult.rows[0]?.total || 0;
    let averageRating = null;
    if (totalReviews > 0) {
      const avgResult = await pool.query(
        'SELECT AVG(rating)::numeric(3,2) AS avg FROM reviews WHERE item_id = $1',
        [itemId]
      );
      averageRating = avgResult.rows[0]?.avg !== null ? parseFloat(avgResult.rows[0].avg) : null;
    }
    res.status(200).json({ itemId, totalReviews, averageRating });
  } catch (err) {
    console.error('GET REVIEW SUMMARY ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  }
});

// CREATE REVIEW
app.post('/', async (req, res) => {
  const { rating: ratingRaw, comment, item_id } = req.body;

  const rating = Number(ratingRaw);
  let user_id = req.get('X-User-UUID') || req.headers['x-user-uuid'];

  if (Number.isNaN(rating) || rating < 0 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be between 0 and 5' });
  }
  // minimal debug removed
  if (!comment) return res.status(400).json({ error: 'Comment is required' });
  if (!user_id) return res.status(401).json({ error: 'Unauthorized' });
  if (!item_id) return res.status(400).json({ error: 'Item ID is required' });

  if (!isUuid(user_id)) {
    console.log('Invalid user ID format: ', user_id);
    console.log('Headers: ', req.headers);
    return res.status(400).json({ error: 'Invalid user ID format' });
  }

  if (!isUuid(item_id)) {
    return res.status(400).json({ error: 'Invalid item ID format' });
  }

  if (comment.length > 500) {
    return res.status(400).json({ error: 'Comment cannot exceed 500 characters' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingReview = await client.query(
      'SELECT id FROM reviews WHERE user_id = $1 AND item_id = $2',
      [user_id, item_id]
    );

    if (existingReview.rowCount > 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'User has already reviewed this item' });
    }

    const result = await client.query(
      `INSERT INTO reviews (rating, comment, user_id, item_id) 
       VALUES ($1, $2, $3, $4) 
       RETURNING id, rating, comment, user_id, item_id, created_at`,
      [rating, comment, user_id, item_id]
    );

    await client.query('COMMIT');

    const createdReview = result.rows[0];

    // Publish review created event to Kafka
    if (reviewKafkaService) {
      reviewKafkaService.publishReviewCreated(createdReview.id, {
        user_id: createdReview.user_id,
        item_id: createdReview.item_id,
        rating: createdReview.rating,
        comment: createdReview.comment,
        created_at: createdReview.created_at
      }).catch(error => {
        console.error('Failed to publish review created event:', error);
      });

      // Publish review metrics for analytics
      reviewKafkaService.publishReviewMetrics(createdReview.id, {
        userId: createdReview.user_id,
        itemId: createdReview.item_id,
        rating: createdReview.rating,
        commentLength: createdReview.comment.length,
        source: 'web'
      }).catch(error => {
        console.error('Failed to publish review metrics:', error);
      });

      // Publish notification event for store owners
      reviewKafkaService.publishNewReviewNotification({
        reviewId: createdReview.id,
        itemId: createdReview.item_id,
        userId: createdReview.user_id,
        rating: createdReview.rating
      }).catch(error => {
        console.error('Failed to publish review notification:', error);
      });
    }

    res.status(201).json({
      message: 'Review created successfully',
      review: createdReview
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CREATE REVIEW ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// DELETE REVIEW
app.delete('/', async (req, res) => {
  const { reviewId } = req.body;

  if (!isUuid(reviewId)) {
    return res.status(400).json({ error: 'Invalid review ID format' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Get review data before deletion for event publishing
    const reviewResult = await client.query(
      'SELECT id, user_id, item_id, rating, comment FROM reviews WHERE id = $1', 
      [reviewId]
    );
    
    if (reviewResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Review not found' });
    }

    const reviewData = reviewResult.rows[0];

    await client.query('DELETE FROM reviews WHERE id = $1', [reviewId]);

    await client.query('COMMIT');

    // Publish review deleted event to Kafka
    if (reviewKafkaService) {
      reviewKafkaService.publishReviewDeleted(reviewId, {
        userId: reviewData.user_id,
        itemId: reviewData.item_id,
        rating: reviewData.rating,
        comment: reviewData.comment
      }).catch(error => {
        console.error('Failed to publish review deleted event:', error);
      });
    }

    res.status(200).json({ message: 'Review deleted successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('DELETE REVIEW ERROR:', err);
    res.status(500).json({ error: 'An internal server error occurred' });
  } finally {
    client.release();
  }
});

// Graceful shutdown handling
const gracefulShutdown = async (signal) => {
  console.log(`Received ${signal}, shutting down gracefully...`);
  
  if (reviewKafkaService) {
    try {
      await reviewKafkaService.disconnect();
      console.log('Kafka service disconnected');
    } catch (error) {
      console.error('Error disconnecting Kafka service:', error);
    }
  }
  
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = { app, pool, createPool, setPool };
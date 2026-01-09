import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { itemAPI } from '../services/api';
import ItemCard from '../components/ItemCard'; // Assuming ItemCard is in components
import './Home.css';

const Home = () => {
  const { user } = useAuth();
  const [newestProducts, setNewestProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchNewestItems = async () => {
      try {
        setLoading(true);
        setError('');
        // Fetch 10 newest items, similar to how Products.js fetches
        const res = await itemAPI.getItems({ sort: 'newest', limit: 10 });
        setNewestProducts(res.data.items || []);
      } catch (err) {
        console.error("Failed to fetch newest items:", err);
        setError('Could not load new arrivals. Please try again later.');
      } finally {
        setLoading(false);
      }
    };

    fetchNewestItems();
  }, []);

  return (
    <>
      <div className="home-container">
        {/* Hero Section */}
        <section className="home-hero">
          <div className="hero-text-content">
            <h1 className="hero-main-title">Let's Go Shoppinggg!</h1>
            <p className="hero-main-subtitle">
              Explore our exclusive collection of hand-picked items, designed to elevate your everyday life.
            </p>
            <div className="hero-actions">
              <Link to="/products" className="btn-cta">Explore Collection</Link>
              {!user && <Link to="/register" className="btn-secondary">Create Account</Link>}
            </div>
          </div>
        </section>

        {/* New Arrivals Section */}
        <section className="new-arrivals">
          <h2 className="section-heading">✨ New Arrivals</h2>
          <p className="section-subheading">Check out the latest products added to our collection.</p>
          
          {loading && <div className="loading-message">Loading products...</div>}
          {error && <div className="error-message">{error}</div>}
          
          {!loading && !error && (
            newestProducts.length > 0 ? (
              <div className="products-grid">
                {newestProducts.map(product => (
                  <ItemCard key={product.id} item={product} showQuickAdd={true} />
                ))}
              </div>
            ) : (
              <div className="empty-state-message">
                <h3>No new products at the moment.</h3>
                <p>Please check back soon!</p>
              </div>
            )
          )}
        </section>

        {/* Promotional Banner Section */}
        <section className="promo-banner">
          <div className="promo-content">
            <h3>Limited Time Offer</h3>
            <p>ALL electronics products are <strong>20% OFF</strong> THIS WEEKEND! </p>
            <Link to="/products?category=electronics" className="btn-promo">Shop Electronics</Link>
          </div>
        </section>

        {/* Why Choose Us Section */}
        <section className="why-choose-us">
            <h2 className="section-heading">Why Shop With Us?</h2>
            <div className="features-grid-minimal">
                <div className="feature-item">
                    <h4>Fast & Reliable Shipping</h4>
                    <p>Get your items delivered to your doorstep quickly and securely with our trusted logistics partners.</p>
                </div>
                <div className="feature-item">
                    <h4>Secure Payments</h4>
                    <p>Your security is our priority. Shop with peace of mind using our encrypted payment gateway.</p>
                </div>
                <div className="feature-item">
                    <h4>Top-Quality Products</h4>
                    <p>We curate the best products from verified sellers, ensuring every item meets our high standards.</p>
                </div>
            </div>
        </section>
      </div>
    </>
  );
};

export default Home;
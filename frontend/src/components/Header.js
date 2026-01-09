import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchFullUserProfile, useAuth } from '../context/AuthContext';
import { isAuthenticated, getAccessToken, userAPI } from '../services/api';
import './Header.css';

const Header = () => {
  const navigate = useNavigate();
  const { userProfile, logout, storeProfile, isStore } = useAuth();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef(null);

  let name = "User";
  if (isStore) {
    name = storeProfile?.name || "Shop Owner";
  } else {
    // Prefer user's profile name or fallback to email prefix
    name = userProfile?.name || userProfile?.email?.split('@')[0] || "User";
  }

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleUserIconClick = () => {
    if (!isAuthenticated()) {
      navigate('/login');
      return;
    }
    setIsDropdownOpen(!isDropdownOpen);
  };

  const handleDropdownItemClick = (action) => {
    setIsDropdownOpen(false);
  
    if (isStore) {
      switch (action) {
        case 'orders':
          navigate('/store-management', { state: { openOrdersTab: true } });
          break;
        case 'logout':
          logout();
          navigate('/');
          break;
        default:
          break;
      }
    } else {
      switch (action) {
        case 'saved':
          navigate('/saved-items');
          break;
        case 'orders':
          navigate('/orders');
          break;
        case 'profile':
          navigate('/profile');
          break;
        case 'logout':
          logout();
          navigate('/');
          break;
        default:
          break;
      }
    }
  };

  const handleCartClick = () => {
    if (!isAuthenticated()) {
      navigate('/login');
      return;
    }
    navigate('/cart');
  };

  const handleLogoClick = () => {
    navigate('/');
  };

  return (
    <header className="main-header">
      <div className="header-container">
        {/* Logo and Sepetix title */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div className="header-logo" onClick={handleLogoClick}>
            <img src="/logo.png" alt="Sepetix Logo" />
          </div>
          <h1 className="header-title"> Sepetix</h1>
        </div>

        {/* Navigation */}
        <nav className="header-nav">
          <button 
            className="nav-link"
            onClick={() => navigate('/')}
          >
            Home
          </button>
          <button 
            className="nav-link"
            onClick={() => navigate('/products')}
          >
            Browse Products
          </button>
          <button 
            className="nav-link"
            onClick={() => navigate('/stores')}
          >
            Stores
          </button>
        </nav>

        {/* Right side actions */}
        <div className="header-actions">
          {/* Cart Button (hidden for store accounts and unauthenticated users) */}
          {isAuthenticated() && !isStore && (
            <button className="cart-button" onClick={handleCartClick}>
              <svg className="cart-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4m0 0L7 13m0 0l-1.5 7.5h9L16 13M9 19.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zM20.5 19.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" />
              </svg>
              <span>My Cart</span>
            </button>
          )}

          {/* Sign In button for unauthenticated users */}
          {!isAuthenticated() && (
            <button className="nav-link" onClick={() => navigate('/login')}>
              Sign In
            </button>
          )}

          {/* Store Management (visible only to store accounts) - placed left of user menu */}
          {isAuthenticated() && isStore && (
            <button className="nav-link" onClick={() => navigate('/store-management')}>
              Store Management
            </button>
          )}

          {/* User Menu (only when authenticated) */}
          {isAuthenticated() && (
            <div className="user-menu" ref={dropdownRef}>
              <button className="user-button" onClick={handleUserIconClick}>
                <svg className="user-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </button>

              {/* Dropdown Menu */}
              {isDropdownOpen && (
                <div className="dropdown-menu">
                  <div className="dropdown-header">
                    <span className="user-name">
                      {name}
                    </span>
                  </div>
                  <div className="dropdown-divider"></div>
                  {!isStore && (
                    <>
                      <button 
                        className="dropdown-item"
                        onClick={() => handleDropdownItemClick('saved')}
                      >
                        <svg className="dropdown-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                        </svg>
                        Saved Items
                      </button>
                      <button 
                        className="dropdown-item"
                        onClick={() => handleDropdownItemClick('profile')}
                      >
                        <svg className="dropdown-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                        Profile
                      </button>
                    </>
                  )}
                  <button 
                    className="dropdown-item"
                    onClick={() => handleDropdownItemClick('orders')}
                  >
                    <svg className="dropdown-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                    </svg>
                    Orders
                  </button>
                  <div className="dropdown-divider"></div>
                  <button 
                    className="dropdown-item logout"
                    onClick={() => handleDropdownItemClick('logout')}
                  >
                    <svg className="dropdown-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                    Logout
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;

import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const StoreRoute = ({ children }) => {
  const { isStore } = useAuth();

  if (isStore) {
    return <Navigate to="/store-management" replace />;
  }

  return children;
};

export default StoreRoute;

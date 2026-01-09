import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/ToastProvider';
import Header from './components/Header';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Profile from './pages/Profile';
import StoreManagement from './pages/StoreManagement';
import StorePage from './pages/StorePage';
import Stores from './pages/Stores';
import Products from './pages/Products';
import ItemDetail from './pages/ItemDetail';
import Cart from './pages/Cart';
import Orders from './pages/Orders';
import OrderDetails from './pages/OrderDetails';
import SavedItems from './pages/SavedItems';
import ReviewNew from './pages/ReviewNew';
import StoreRoute from './components/StoreRoute';
import FAQ from './pages/FAQ';
import Contact from './pages/Contact';
import TermsOfService from './pages/TermsOfService';
import Payment from './pages/Payment';
import PaymentSuccess from './pages/PaymentSuccess';
import Footer from './components/Footer';
import './App.css';
import './debug-auth'; // Debug authentication script

function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Router>
          <div className="app">
            <Header />
            <main className="main-content">
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/store-management" element={<StoreManagement />} />
                <Route path="/store/:storeId" element={<StorePage />} />
                <Route path="/stores" element={<Stores />} />
                <Route path="/products" element={<Products />} />
                <Route path="/item/:itemId" element={<ItemDetail />} />
                <Route path="/cart" element={<Cart />} />
                <Route path="/orders" element={<StoreRoute><Orders /></StoreRoute>} />
                <Route path="/orders/:orderId" element={<OrderDetails />} />
                <Route path="/saved-items" element={<SavedItems />} />
                <Route path="/review/new" element={<ReviewNew />} />
                <Route path="/faq" element={<FAQ />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/terms-of-service" element={<TermsOfService />} />
                <Route path="/payment" element={<Payment />} />
                <Route path="/payment-success" element={<PaymentSuccess />} />
              </Routes>
            </main>
            <Footer />
          </div>
        </Router>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;

import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

import './Auth.css';

// --- Validation Helpers ---
const validateEmail = (email) => {
  if (!email) return "Email is required.";
  const re = /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
  if (!re.test(String(email).toLowerCase())) return "Please enter a valid email address.";
  return "";
};

const validatePhoneNumber = (countryCode, phone) => {
    if (!phone) return "Phone number is required.";
    if (!countryCode) return "Country code is required.";

    const fullPhoneNumber = `${countryCode}${phone}`.replace(/\D/g, '');
    
    // Basic validation: check if it has between 10 and 15 digits total.
    if (fullPhoneNumber.length < 10 || fullPhoneNumber.length > 15) {
        return "Please enter a valid phone number.";
    }
    return "";
}

// --- Formatting Helper ---
const formatPhoneNumber = (value) => {
    if (!value) return value;
    
    const digitsOnly = value.replace(/\D/g, '');
    const limitedDigits = digitsOnly.substring(0, 10); // Limit to 10 digits for formatting (e.g., US number)
    
    let formattedNumber = '';
    if (limitedDigits.length > 0) {
        formattedNumber = `(${limitedDigits.substring(0, 3)}`;
    }
    if (limitedDigits.length > 3) {
        formattedNumber += `) ${limitedDigits.substring(3, 6)}`;
    }
    if (limitedDigits.length > 6) {
        formattedNumber += `-${limitedDigits.substring(6, 10)}`;
    }
    
    return formattedNumber;
};


const PasswordStrengthIndicator = ({ password }) => {
    const hasMinLength = password.length >= 8;
    const hasNumber = /\d/.test(password);

    return (
        <div className="password-strength-indicator">
            <p className={hasMinLength ? 'valid' : 'invalid'}>
                {hasMinLength ? '✓' : '✗'} At least 8 characters
            </p>
            <p className={hasNumber ? 'valid' : 'invalid'}>
                {hasNumber ? '✓' : '✗'} At least 1 number
            </p>
        </div>
    );
};


const Register = () => {
  const [formData, setFormData] = useState({
    name: '',
    surname: '',
    email: '',
    countryCode: '',
    phone: '',
    password: '',
    confirmPassword: ''
  });
  const [errors, setErrors] = useState({});
  const [success, setSuccess] = useState('');
  
  const { register, loading, error: apiError, clearError } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (apiError) clearError();
  }, [formData, apiError, clearError]);


  const handleChange = (e) => {
    const { name, value } = e.target;

    if (name === 'phone') {
        const formattedPhone = formatPhoneNumber(value);
        setFormData({ ...formData, [name]: formattedPhone });
    } else if (name === 'countryCode') {
        // Ensure country code starts with '+' and contains only digits after that
        const digits = value.replace(/\D/g, '');
        const sanitizedCode = digits ? `+${digits}` : '';
        setFormData({ ...formData, [name]: sanitizedCode });
    } else {
        setFormData({ ...formData, [name]: value });
    }

    if (errors[name]) {
      setErrors({ ...errors, [name]: '' });
    }
     if (name === 'countryCode' && errors.phone) {
      setErrors({ ...errors, phone: '' });
    }
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    let newError = '';

    switch (name) {
      case 'email':
        newError = validateEmail(value);
        setErrors({ ...errors, email: newError });
        break;
      case 'phone':
      case 'countryCode':
        newError = validatePhoneNumber(formData.countryCode, formData.phone);
        setErrors({ ...errors, phone: newError });
        break;
      case 'password':
        if (!value) newError = "Password is required.";
        else if (value.length < 8 || !/\d/.test(value)) {
            newError = "Password does not meet the requirements.";
        }
        setErrors({ ...errors, password: newError });
        break;
      case 'confirmPassword':
        if (!value) newError = "Please confirm your password.";
        else if (formData.password && value !== formData.password) {
          newError = "Passwords do not match.";
        }
        setErrors({ ...errors, confirmPassword: newError });
        break;
      case 'name':
        if (!value) newError = "First name is required.";
        setErrors({ ...errors, name: newError });
        break;
      case 'surname':
        if (!value) newError = "Last name is required.";
        setErrors({ ...errors, surname: newError });
        break;
      default:
        break;
    }
  };


  const validateForm = () => {
    const newErrors = {};
    
    if (!formData.name.trim()) newErrors.name = "First name is required.";
    if (!formData.surname.trim()) newErrors.surname = "Last name is required.";
    
    const emailError = validateEmail(formData.email);
    if (emailError) newErrors.email = emailError;

    const phoneError = validatePhoneNumber(formData.countryCode, formData.phone);
    if (phoneError) newErrors.phone = phoneError;
    
    if (!formData.password) newErrors.password = "Password is required.";
    else if (formData.password.length < 8 || !/\d/.test(formData.password)) {
        newErrors.password = "Password does not meet the requirements.";
    }

    if (!formData.confirmPassword) newErrors.confirmPassword = "Please confirm your password.";
    else if (formData.password !== formData.confirmPassword) {
        newErrors.confirmPassword = "Passwords do not match.";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSuccess('');

    if (!validateForm()) {
      return;
    }

    const fullPhoneNumber = `${formData.countryCode}${formData.phone}`.replace(/\D/g, '');

    const userData = {
      name: formData.name.trim(),
      surname: formData.surname.trim(),
      phone: fullPhoneNumber
    };

    const result = await register(formData.email, formData.password, userData);
    
    if (result.success) {
      setSuccess('Registration successful! Redirecting to home...');
      setFormData({ 
        name: '', surname: '', email: '', countryCode: '', phone: '',
        password: '', confirmPassword: ''
      });
      setErrors({});
      setTimeout(() => {
        navigate('/');
      }, 2000);
    } 
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-header">
          <h2>Create Account</h2>
          <p>Join us today</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form" noValidate>
          {apiError && <div className="error-message">{apiError}</div>}
          {success && <div className="success-message">{success}</div>}

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="name">First Name *</label>
              <input
                type="text" id="name" name="name"
                value={formData.name}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="Enter your first name"
                className={errors.name ? 'input-error' : ''}
              />
              <span className="input-error-message">{errors.name}</span>
            </div>
            <div className="form-group">
              <label htmlFor="surname">Last Name *</label>
              <input
                type="text" id="surname" name="surname"
                value={formData.surname}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="Enter your last name"
                className={errors.surname ? 'input-error' : ''}
              />
              <span className="input-error-message">{errors.surname}</span>
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="email">Email *</label>
            <input
              type="email" id="email" name="email"
              value={formData.email}
              onChange={handleChange}
              onBlur={handleBlur}
              placeholder="Enter your email"
              className={errors.email ? 'input-error' : ''}
            />
            <span className="input-error-message">{errors.email}</span>
          </div>

          <div className="form-group">
            <label htmlFor="phone">Phone Number *</label>
            <div className="phone-input-group">
                <input
                    type="tel"
                    name="countryCode"
                    className={`country-code-input ${errors.phone ? 'input-error' : ''}`}
                    value={formData.countryCode}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="+1"
                    maxLength="4"
                />
                <input
                    type="tel" id="phone" name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="(555) 555-5555"
                    className={`phone-number-input ${errors.phone ? 'input-error' : ''}`}
                />
            </div>
            <span className="input-error-message">{errors.phone}</span>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="password">Password *</label>
              <input
                type="password" id="password" name="password"
                value={formData.password}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="Enter your password"
                className={errors.password ? 'input-error' : ''}
              />
              <span className="input-error-message">{errors.password}</span>
            </div>
            <div className="form-group">
              <label htmlFor="confirmPassword">Confirm Password *</label>
              <input
                type="password" id="confirmPassword" name="confirmPassword"
                value={formData.confirmPassword}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="Confirm your password"
                className={errors.confirmPassword ? 'input-error' : ''}
              />
              <span className="input-error-message">{errors.confirmPassword}</span>
            </div>
          </div>
          
          <PasswordStrengthIndicator password={formData.password} />

          <button type="submit" className="auth-btn" disabled={loading}>
            {loading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <div className="auth-footer">
          <p>
            Already have an account?{' '}
            <Link to="/login" className="auth-link">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Register;

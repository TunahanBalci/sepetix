import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import './Profile.css';
import { authAPI } from '../services/api';

// --- Validation Helpers ---
const validateEmail = (email) => {
  if (!email) return "Email is required.";
  const re = /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
  if (!re.test(String(email).toLowerCase())) return "Please enter a valid email address.";
  return "";
};

const validatePhoneNumber = (countryCode, phone) => {
    // Phone number is optional, so only validate if one of the fields is filled
    if (!countryCode && !phone) return "";

    if (!countryCode) return "Country code is required.";
    if (!phone) return "Phone number is required.";

    const fullPhoneNumber = `${countryCode}${phone}`.replace(/\D/g, '');
    
    if (fullPhoneNumber.length < 10 || fullPhoneNumber.length > 15) {
        return "Please enter a valid phone number.";
    }
    return "";
}

// --- Formatting Helper for the main phone number part ---
const formatMainPhoneNumber = (value) => {
    if (!value) return value;
    
    const digitsOnly = value.replace(/\D/g, '');
    const limitedDigits = digitsOnly.substring(0, 10);
    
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


const Profile = () => {
  const { user, userProfile, isStore, storeProfile, loading, updateUserProfile, convertToStore, logout, refreshUserProfile } = useAuth();
  const navigate = useNavigate();
  
  const [isEditing, setIsEditing] = useState(false);
  const [updateLoading, setUpdateLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showConvertModal, setShowConvertModal] = useState(false);
  
  const [formData, setFormData] = useState({ name: '', surname: '', countryCode: '', phone: '' });
  const [formErrors, setFormErrors] = useState({});

  const [storeData, setStoreData] = useState({ store_name: '', store_description: '' });
  
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [changePasswordLoading, setChangePasswordLoading] = useState(false);
  const [changePasswordMessage, setChangePasswordMessage] = useState({text: '', type: ''});
  const [changePasswordForm, setChangePasswordForm] = useState({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
  const [changePasswordErrors, setChangePasswordErrors] = useState({});

  const [showChangeEmailModal, setShowChangeEmailModal] = useState(false);
  const [changeEmailLoading, setChangeEmailLoading] = useState(false);
  const [changeEmailMessage, setChangeEmailMessage] = useState({text: '', type: ''});
  const [changeEmailForm, setChangeEmailForm] = useState({ currentPassword: '', newEmail: '' });
  const [changeEmailErrors, setChangeEmailErrors] = useState({});

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/login');
      return;
    }
    if (isStore && storeProfile) {
        navigate('/store-management');
        return;
    }
    loadUserProfile();
  }, [user, isStore, storeProfile, loading, navigate]);

  const loadUserProfile = async () => {
    if (!user?.id) return;
    try {
      setProfileLoading(true);
      await refreshUserProfile();
    } catch (error) {
      setError('Failed to load profile information');
    } finally {
      setProfileLoading(false);
    }
  };

  const parseAndSetPhone = (profile) => {
    const fullPhone = profile?.phone || '';
    const digitsOnly = fullPhone.replace(/\D/g, '');
    let countryCode = '';
    let phone = '';

    // Simple parser: assumes last 10 digits are the number, rest is country code
    if (digitsOnly.length > 10) {
        const countryCodeLength = digitsOnly.length - 10;
        countryCode = `+${digitsOnly.substring(0, countryCodeLength)}`;
        phone = formatMainPhoneNumber(digitsOnly.substring(countryCodeLength));
    } else if (digitsOnly.length > 0) {
        phone = formatMainPhoneNumber(digitsOnly);
    }

    setFormData({
        name: profile?.name || '',
        surname: profile?.surname || '',
        countryCode: countryCode,
        phone: phone
    });
  }

  useEffect(() => {
    if (userProfile) {
      parseAndSetPhone(userProfile);
    }
  }, [userProfile]);

  const handleEditToggle = () => {
    setIsEditing(!isEditing);
    setError('');
    setSuccess('');
    setFormErrors({});
    if (isEditing) {
      // Reset form data to current profile state when canceling
      parseAndSetPhone(userProfile);
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    
    if (name === 'phone') {
        setFormData({ ...formData, [name]: formatMainPhoneNumber(value) });
    } else if (name === 'countryCode') {
        const digits = value.replace(/\D/g, '');
        const sanitizedCode = digits ? `+${digits}` : '';
        setFormData({ ...formData, [name]: sanitizedCode });
    } else {
        setFormData({ ...formData, [name]: value });
    }

    if (formErrors[name] || (name === 'countryCode' && formErrors.phone)) {
        setFormErrors({ ...formErrors, phone: '' });
    }
  };
  
  const handleInputBlur = (e) => {
      const { name, value } = e.target;
      let error = '';
      if (!value.trim() && name !== 'phone' && name !== 'countryCode') {
          error = `${name.charAt(0).toUpperCase() + name.slice(1)} is required.`;
          setFormErrors({ ...formErrors, [name]: error });
      } else if (name === 'phone' || name === 'countryCode') {
          error = validatePhoneNumber(formData.countryCode, formData.phone);
          setFormErrors({ ...formErrors, phone: error });
      }
  };

  const validateProfileForm = () => {
      const newErrors = {};
      if (!formData.name.trim()) newErrors.name = "First name is required.";
      if (!formData.surname.trim()) newErrors.surname = "Last name is required.";
      const phoneError = validatePhoneNumber(formData.countryCode, formData.phone);
      if (phoneError) newErrors.phone = phoneError;
      setFormErrors(newErrors);
      return Object.keys(newErrors).length === 0;
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    if (!validateProfileForm()) return;

    setUpdateLoading(true);
    setError('');
    setSuccess('');

    try {
      const fullPhoneNumber = `${formData.countryCode}${formData.phone}`.replace(/\D/g, '');
      const result = await updateUserProfile(user.id, {
          name: formData.name,
          surname: formData.surname,
          phone: fullPhoneNumber
      });
      if (result.success) {
        setSuccess('Profile updated successfully!');
        setIsEditing(false);
      } else {
        setError(result.error || 'Failed to update profile');
      }
    } catch (error) {
      setError('An unexpected error occurred');
    } finally {
      setUpdateLoading(false);
    }
  };

    const handleConvertToStore = async () => {
        if (!storeData.store_name.trim()) {
        setError('Store name is required');
        return;
        }
        if (storeData.store_description && storeData.store_description.length > 50) {
        setError('Store description must be at most 50 characters');
        return;
        }

        setUpdateLoading(true);
        setError('');

        try {
        const result = await convertToStore(storeData);
        
        if (result.success) {
            setSuccess('Account converted to store successfully! You will be logged out...');
            setTimeout(() => {
            logout();
            navigate('/login');
            }, 2000);
        } else {
            setError(result.error || 'Failed to convert to store');
        }
        } catch (error) {
        setError('An unexpected error occurred');
        } finally {
        setUpdateLoading(false);
        }
    };
    const handleStoreInputChange = (e) => {
        setStoreData({
            ...storeData,
            [e.target.name]: e.target.value
        });
    };

  // --- Change Password ---
  const handlePasswordChange = (e) => {
      const { name, value } = e.target;
      setChangePasswordForm({ ...changePasswordForm, [name]: value });
      if (changePasswordErrors[name]) {
          setChangePasswordErrors({ ...changePasswordErrors, [name]: '' });
      }
      setChangePasswordMessage({text: '', type: ''});
  };

  const handlePasswordBlur = (e) => {
      const { name, value } = e.target;
      let error = '';
      switch(name) {
          case 'currentPassword':
              if (!value) error = 'Current password is required.';
              break;
          case 'newPassword':
              if (!value) error = 'New password is required.';
              else if (value.length < 8 || !/\d/.test(value)) {
                  error = "Password does not meet requirements.";
              }
              break;
          case 'confirmNewPassword':
              if (!value) error = 'Please confirm your new password.';
              else if (changePasswordForm.newPassword !== value) {
                  error = 'Passwords do not match.';
              }
              break;
          default: break;
      }
      setChangePasswordErrors({ ...changePasswordErrors, [name]: error });
  };
  
  const validatePasswordForm = () => {
      const newErrors = {};
      if (!changePasswordForm.currentPassword) newErrors.currentPassword = "Current password is required.";
      if (!changePasswordForm.newPassword) newErrors.newPassword = "New password is required.";
      else if (changePasswordForm.newPassword.length < 8 || !/\d/.test(changePasswordForm.newPassword)) {
          newErrors.newPassword = "Password does not meet requirements.";
      }
      if (changePasswordForm.newPassword !== changePasswordForm.confirmNewPassword) {
          newErrors.confirmNewPassword = "Passwords do not match.";
      }
      setChangePasswordErrors(newErrors);
      return Object.keys(newErrors).length === 0;
  };

  const handleChangePassword = async () => {
      if (!validatePasswordForm()) return;
      
      setChangePasswordLoading(true);
      setChangePasswordMessage({text: '', type: ''});
      try {
          await authAPI.changePassword(changePasswordForm.currentPassword, changePasswordForm.newPassword);
          setChangePasswordMessage({ text: 'Password changed successfully. You can now close this window.', type: 'success' });
          setChangePasswordForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
          setChangePasswordErrors({});
      } catch (e) {
          setChangePasswordMessage({ text: e.response?.data?.message || 'Failed to change password.', type: 'error' });
      } finally {
          setChangePasswordLoading(false);
      }
  };

  // --- Change Email ---
  const handleEmailChange = (e) => {
      const { name, value } = e.target;
      setChangeEmailForm({ ...changeEmailForm, [name]: value });
      if (changeEmailErrors[name]) {
          setChangeEmailErrors({ ...changeEmailErrors, [name]: '' });
      }
      setChangeEmailMessage({text: '', type: ''});
  };

  const handleEmailBlur = (e) => {
      const { name, value } = e.target;
      let error = '';
      if (name === 'currentPassword' && !value) {
          error = 'Password is required to change email.';
      } else if (name === 'newEmail') {
          error = validateEmail(value);
      }
      setChangeEmailErrors({ ...changeEmailErrors, [name]: error });
  };

  const validateEmailForm = () => {
      const newErrors = {};
      if (!changeEmailForm.currentPassword) newErrors.currentPassword = "Password is required.";
      const emailError = validateEmail(changeEmailForm.newEmail);
      if (emailError) newErrors.newEmail = emailError;
      setChangeEmailErrors(newErrors);
      return Object.keys(newErrors).length === 0;
  };

  const handleChangeEmail = async () => {
      if (!validateEmailForm()) return;

      setChangeEmailLoading(true);
      setChangeEmailMessage({text: '', type: ''});
      try {
          await authAPI.changeEmail(changeEmailForm.currentPassword, changeEmailForm.newEmail);
          setChangeEmailMessage({ text: 'Email changed successfully. Please re-login.', type: 'success' });
          setTimeout(() => logout(), 3000);
      } catch (e) {
          setChangeEmailMessage({ text: e.response?.data?.message || 'Failed to change email.', type: 'error' });
      } finally {
          setChangeEmailLoading(false);
      }
  };


  if (loading || profileLoading) {
    return <div className="loading-container">Loading...</div>;
  }
   if (!user) {
    return <div className="loading-container">Loading...</div>;
  }

  return (
    <div className="profile-container">
      <div className="profile-card">
        <div className="profile-header">
            <div className="profile-image">
                <img src="/nfs/images/users/default.png" alt="Profile" />
            </div>
            <div className="profile-info">
                <h2>{userProfile?.name} {userProfile?.surname}</h2>
                <p className="profile-email">{user.email}</p>
            </div>
            <div className="profile-actions">
                <button onClick={handleEditToggle} className="btn btn-secondary">{isEditing ? 'Cancel' : 'Edit Profile'}</button>
                <button onClick={() => { setShowChangePasswordModal(true); setChangePasswordMessage({text: '', type: ''}); setChangePasswordErrors({}); setChangePasswordForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' }) }} className="btn btn-secondary">Change Password</button>
                <button onClick={() => { setShowChangeEmailModal(true); setChangeEmailMessage({text: '', type: ''}); setChangeEmailErrors({}); setChangeEmailForm({ currentPassword: '', newEmail: '' }) }} className="btn btn-secondary">Change Email</button>
            </div>
        </div>

        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}

        <div className="profile-content">
          {isEditing ? (
            <form onSubmit={handleUpdateProfile} className="profile-form" noValidate>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="name">First Name</label>
                  <input type="text" id="name" name="name" value={formData.name} onChange={handleInputChange} onBlur={handleInputBlur} className={formErrors.name ? 'input-error' : ''} />
                  <span className="input-error-message">{formErrors.name}</span>
                </div>
                <div className="form-group">
                  <label htmlFor="surname">Last Name</label>
                  <input type="text" id="surname" name="surname" value={formData.surname} onChange={handleInputChange} onBlur={handleInputBlur} className={formErrors.surname ? 'input-error' : ''} />
                  <span className="input-error-message">{formErrors.surname}</span>
                </div>
              </div>
              <div className="form-group">
                <label htmlFor="phone">Phone Number</label>
                <div className="phone-input-group">
                    <input type="tel" name="countryCode" className={`country-code-input ${formErrors.phone ? 'input-error' : ''}`} value={formData.countryCode} onChange={handleInputChange} onBlur={handleInputBlur} placeholder="+1" maxLength="4" />
                    <input type="tel" id="phone" name="phone" value={formData.phone} onChange={handleInputChange} onBlur={handleInputBlur} placeholder="(555) 555-5555" className={`phone-number-input ${formErrors.phone ? 'input-error' : ''}`} />
                </div>
                <span className="input-error-message">{formErrors.phone}</span>
              </div>
              <div className="form-actions">
                <button type="submit" className="btn btn-primary" disabled={updateLoading}>{updateLoading ? 'Updating...' : 'Update Profile'}</button>
                <button type="button" onClick={handleEditToggle} className="btn btn-secondary">Cancel</button>
              </div>
            </form>
          ) : (
            <div className="profile-details">
                <div className="detail-group">
                    <label>Phone Number</label>
                    <p>{formData.countryCode} {formData.phone || 'Not provided'}</p>
                </div>
                <div className="detail-group">
                    <label>Member Since</label>
                    <p>{userProfile?.created_at ? new Date(userProfile.created_at).toLocaleDateString('en-GB') : 'Recently joined'}</p>
                </div>
                <div className="profile-footer">
                    <button onClick={() => setShowConvertModal(true)} className="btn btn-warning">Convert to Store Account</button>
                </div>
            </div>
          )}
        </div>
      </div>

    {showConvertModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h3>Convert to Store Account</h3>
              <button onClick={() => setShowConvertModal(false)} className="modal-close">×</button>
            </div>
            <div className="modal-content">
              <p className="warning-text">⚠️ Warning: Converting to a store account will delete your user profile. This action cannot be undone.</p>
              <form className="store-form">
                <div className="form-group">
                  <label htmlFor="store_name">Store Name *</label>
                  <input type="text" id="store_name" name="store_name" value={storeData.store_name} onChange={handleStoreInputChange} required placeholder="Enter your store name"/>
                </div>
                <div className="form-group">
                  <label htmlFor="store_description">Store Description</label>
                  <textarea id="store_description" name="store_description" value={storeData.store_description} onChange={handleStoreInputChange} placeholder="Describe your store..." rows="3" maxLength={50}/>
                  <small className="form-text">Maximum 50 characters</small>
                </div>
              </form>
            </div>
            <div className="modal-actions">
              <button onClick={handleConvertToStore} className="btn btn-danger" disabled={updateLoading}>{updateLoading ? 'Converting...' : 'Convert to Store'}</button>
              <button onClick={() => setShowConvertModal(false)} className="btn btn-secondary">Cancel</button>
            </div>
          </div>
        </div>
    )}

      {/* Change Password Modal */}
      {showChangePasswordModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h3>Change Password</h3>
              <button onClick={() => setShowChangePasswordModal(false)} className="modal-close">×</button>
            </div>
            <div className="modal-content">
              <div className="form-group">
                <label htmlFor="currentPassword">Current Password</label>
                <input type="password" id="currentPassword" name="currentPassword" value={changePasswordForm.currentPassword} onChange={handlePasswordChange} onBlur={handlePasswordBlur} className={changePasswordErrors.currentPassword ? 'input-error' : ''} />
                <span className="input-error-message">{changePasswordErrors.currentPassword}</span>
              </div>
              <div className="form-group">
                <label htmlFor="newPassword">New Password</label>
                <input type="password" id="newPassword" name="newPassword" value={changePasswordForm.newPassword} onChange={handlePasswordChange} onBlur={handlePasswordBlur} className={changePasswordErrors.newPassword ? 'input-error' : ''} />
                <span className="input-error-message">{changePasswordErrors.newPassword}</span>
              </div>
               <div className="form-group">
                <label htmlFor="confirmNewPassword">Confirm New Password</label>
                <input type="password" id="confirmNewPassword" name="confirmNewPassword" value={changePasswordForm.confirmNewPassword} onChange={handlePasswordChange} onBlur={handlePasswordBlur} className={changePasswordErrors.confirmNewPassword ? 'input-error' : ''} />
                <span className="input-error-message">{changePasswordErrors.confirmNewPassword}</span>
              </div>
              <PasswordStrengthIndicator password={changePasswordForm.newPassword} />
              {changePasswordMessage.text && <div className={changePasswordMessage.type === 'success' ? 'success-message' : 'error-message'}>{changePasswordMessage.text}</div>}
            </div>
            <div className="modal-actions">
              <button className="btn btn-primary" disabled={changePasswordLoading} onClick={handleChangePassword}>{changePasswordLoading ? 'Saving...' : 'Save New Password'}</button>
              <button className="btn btn-secondary" onClick={() => setShowChangePasswordModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Change Email Modal */}
      {showChangeEmailModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h3>Change Email</h3>
              <button onClick={() => setShowChangeEmailModal(false)} className="modal-close">×</button>
            </div>
            <div className="modal-content">
              <div className="form-group">
                <label htmlFor="currentPasswordEmail">Current Password</label>
                <input type="password" id="currentPasswordEmail" name="currentPassword" value={changeEmailForm.currentPassword} onChange={handleEmailChange} onBlur={handleEmailBlur} className={changeEmailErrors.currentPassword ? 'input-error' : ''} />
                <span className="input-error-message">{changeEmailErrors.currentPassword}</span>
              </div>
              <div className="form-group">
                <label htmlFor="newEmail">New Email</label>
                <input type="email" id="newEmail" name="newEmail" value={changeEmailForm.newEmail} onChange={handleEmailChange} onBlur={handleEmailBlur} className={changeEmailErrors.newEmail ? 'input-error' : ''} />
                <span className="input-error-message">{changeEmailErrors.newEmail}</span>
              </div>
              {changeEmailMessage.text && <div className={changeEmailMessage.type === 'success' ? 'success-message' : 'error-message'}>{changeEmailMessage.text}</div>}
            </div>
            <div className="modal-actions">
              <button className="btn btn-primary" disabled={changeEmailLoading} onClick={handleChangeEmail}>{changeEmailLoading ? 'Saving...' : 'Save New Email'}</button>
              <button className="btn btn-secondary" onClick={() => setShowChangeEmailModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Profile;

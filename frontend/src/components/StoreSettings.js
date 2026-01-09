import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { storeAPI, uploadAPI } from '../services/api';
import './StoreSettings.css';

const StoreSettings = ({ isOpen, onClose, onStoreUpdated }) => {
  const { user, storeProfile, refreshStoreProfile } = useAuth();
  const [formData, setFormData] = useState({
    name: '',
    description: ''
  });
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Initialize form data when store profile changes
  useEffect(() => {
    if (storeProfile) {
      setFormData({
        name: storeProfile.name || '',
        description: storeProfile.description || '',
      });
      setImagePreview(storeProfile.image_url || '');
    }
  }, [storeProfile]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Validate image
    try {
      uploadAPI.validateImages([file]);
      
      setSelectedImage(file);
      
      // Create preview URL
      const previewUrl = URL.createObjectURL(file);
      setImagePreview(previewUrl);
      setError('');
    } catch (error) {
      setError(error.message);
      setSelectedImage(null);
    }
  };

  const handleRemoveImage = () => {
    setSelectedImage(null);
    setImagePreview(storeProfile?.image_url || '');
    // Reset file input
    const fileInput = document.getElementById('store-image-input');
    if (fileInput) {
      fileInput.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    if (!user || !storeProfile) {
      setError('Authentication required');
      setLoading(false);
      return;
    }

    try {
      let updatedFields = {};
      let hasChanges = false;

      // Check if name changed
      if (formData.name.trim() !== storeProfile.name) {
        updatedFields.name = formData.name.trim();
        hasChanges = true;
      }

      // Check if description changed (max 50 chars)
      if ((formData.description || '').trim() !== (storeProfile.description || '')) {
        updatedFields.description = (formData.description || '').trim().slice(0, 50);
        hasChanges = true;
      }

      // Update store name if changed
      if (hasChanges) {
        const updateResponse = await storeAPI.updateStore(storeProfile.id, updatedFields);
        console.log('Store updated:', updateResponse.data);
      }

      // Upload new image if selected
      if (selectedImage) {
        setImageUploading(true);
        try {
          console.log('Uploading store image for store ID:', storeProfile.id);
          console.log('Selected image:', selectedImage);
          const imageResponse = await uploadAPI.uploadStoreImage(storeProfile.id, selectedImage);
          console.log('Store image uploaded:', imageResponse);
          
          // The image URL will be updated via Kafka event processing
          // For now, we can optimistically update the preview
          hasChanges = true;
        } catch (imageError) {
          console.error('Image upload failed:', imageError);
          setError('Failed to upload image: ' + (imageError.response?.data?.error || imageError.message));
          setImageUploading(false);
          setLoading(false);
          return;
        }
        setImageUploading(false);
      }

      if (hasChanges) {
        setSuccess('Store settings updated successfully!');
        
        // Refresh store profile to get updated data
        setTimeout(async () => {
          await refreshStoreProfile();
          if (onStoreUpdated) {
            onStoreUpdated();
          }
        }, 1000);
      } else {
        setSuccess('No changes detected.');
      }

    } catch (error) {
      console.error('Error updating store:', error);
      setError('Failed to update store: ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setError('');
    setSuccess('');
    setSelectedImage(null);
    if (storeProfile) {
      setFormData({
        name: storeProfile.name || '',
      });
      setImagePreview(storeProfile.image_url || '');
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="store-settings-overlay">
      <div className="store-settings-container">
        <div className="store-settings-header">
          <h2>Store Settings</h2>
          <button 
            className="close-btn"
            onClick={handleClose}
            disabled={loading}
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="store-settings-form">
          {error && (
            <div className="error-message">
              {error}
            </div>
          )}

          {success && (
            <div className="success-message">
              {success}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="name">Store Name *</label>
            <input
              type="text"
              id="name"
              name="name"
              value={formData.name}
              onChange={handleInputChange}
              placeholder="Enter store name"
              required
              disabled={loading}
              maxLength={255}
            />
          </div>

          <div className="form-group">
            <label htmlFor="description">Store Description (max 50 chars)</label>
            <textarea
              id="description"
              name="description"
              value={formData.description}
              onChange={handleInputChange}
              placeholder="Describe your store..."
              rows="2"
              maxLength={50}
              disabled={loading}
            />
            <small className="form-help">Maximum 50 characters</small>
          </div>

          <div className="form-group">
            <label htmlFor="store-image-input">Store Image (Max 1MB)</label>
            <input
              type="file"
              id="store-image-input"
              accept="image/*"
              onChange={handleImageChange}
              disabled={loading}
            />
            <small className="form-help">
              Upload a new image for your store. Current image will be replaced.
            </small>
          </div>

          {imagePreview && (
            <div className="image-preview-section">
              <label>Image Preview</label>
              <div className="image-preview-container">
                <img 
                  src={imagePreview} 
                  alt="Store preview" 
                  className="store-image-preview"
                />
                {selectedImage && (
                  <button
                    type="button"
                    className="remove-image-btn"
                    onClick={handleRemoveImage}
                    disabled={loading}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="cancel-btn"
              onClick={handleClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="save-btn"
              disabled={loading || imageUploading}
            >
              {loading ? 'Saving...' : imageUploading ? 'Uploading Image...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default StoreSettings;

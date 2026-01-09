import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { getAccessToken, itemAPI } from '../services/api';
import './ItemForm.css';

// Helper functions moved from itemAPI
const validateImages = (images) => {
  if (images.length > 4) {
    throw new Error('Maximum 4 images allowed');
  }

  const maxSize = 1024 * 1024; // 1MB
  for (let i = 0; i < images.length; i++) {
    if (images[i].size > maxSize) {
      throw new Error(`Image ${i + 1} is too large. Maximum size is 1MB.`);
    }
  }

  return true;
};

const validateDescription = (description, images = []) => {
  const descriptionSize = new Blob([description]).size;
  const totalImageSize = images.reduce((total, image) => total + image.size, 0);
  const totalSize = descriptionSize + totalImageSize;
  const maxTotalSize = 4 * 1024 * 1024; // 4MB

  if (totalSize > maxTotalSize) {
    throw new Error('Description with images exceeds 4MB limit');
  }

  return true;
};

// New helper function to format category names for display
const formatCategoryName = (name) => {
  if (!name) return '';
  const minorWords = new Set(['and', 'or', 'the', 'a', 'an', 'in', 'on', 'at', 'for', 'to']);
  return name
    .split('_')
    .map((word, index) => {
      if (index === 0 || !minorWords.has(word.toLowerCase())) {
        return word.charAt(0).toUpperCase() + word.slice(1);
      }
      return word;
    })
    .join(' ');
};


const ItemForm = ({ item = null, onSave, onCancel, isOpen }) => {
  const { user, storeProfile } = useAuth();
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    price: '',
    stock: '',
    brand: '',
    category_id: '', // Added category_id to form state
    discount_percentage: 0,
    shipping_price: 0,
    free_shipping: false,
  });

  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [images, setImages] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Fetch categories when the form is opened
  useEffect(() => {
    if (isOpen) {
      const fetchCategories = async () => {
        setCategoriesLoading(true);
        try {
          const response = await itemAPI.getCategories();
          setCategories(response.data || []);
        } catch (err) {
          setError('Could not load categories.');
          console.error('Failed to fetch categories:', err);
        } finally {
          setCategoriesLoading(false);
        }
      };
      fetchCategories();
    }
  }, [isOpen]);

  // Initialize form data when item prop changes
  useEffect(() => {
    if (item) {
      setFormData({
        title: item.title || '',
        description: item.description || '',
        price: item.price || 0,
        stock: item.stock || 0,
        brand: item.brand || '',
        category_id: item.category_id || '', // Initialize category
        discount_percentage: item.discount_percentage || 0,
        shipping_price: item.shipping_price ?? 0,
        free_shipping: (item.shipping_price ?? 0) === 0,
      });

      // Set existing images if editing
      const existingPreviews = [];
      if (item.main_image_url) {
        existingPreviews.push(item.main_image_url);
      }
      if (item.additional_images) {
        item.additional_images.forEach(img => {
          existingPreviews.push(img.image_url);
        });
      }
      setImagePreviews(existingPreviews);
      setImages([]);

      if (item.properties && Array.isArray(item.properties)) {
        setProperties(item.properties.map(prop => ({
          property_name: prop.property_name || '',
          property_value: prop.property_value || ''
        })));
      } else {
        setProperties([]);
      }
    } else {
      // Reset form for new item
      setFormData({
        title: '',
        description: '',
        price: '',
        stock: '',
        brand: '',
        category_id: '', // Reset category
        discount_percentage: 0,
        shipping_price: 0,
        free_shipping: false,
      });
      setImages([]);
      setImagePreviews([]);
      setProperties([]);
    }
    setError('');
  }, [item, isOpen]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;

    // Special handling for numeric fields
    if (name === 'price' || name === 'stock' || name === 'shipping_price') {
      if (value === '' || /^\d*\.?\d*$/.test(value)) {
         setFormData(prev => ({ ...prev, [name]: value }));
      }
      return;
    }

    if (name === 'stock' && !/^\d*$/.test(value)) {
      return;
    }

    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files);
    try {
      validateImages(files);
      validateDescription(formData.description, files);
      setImages(files);
      const previews = files.map(file => URL.createObjectURL(file));
      setImagePreviews(previews);
      setError('');
    } catch (error) {
      setError(error.message);
    }
  };

  const processImages = async (imageFiles) => {
    return await Promise.all(
      imageFiles.map((file, index) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({
          data: reader.result,
          name: file.name,
          type: file.type,
          size: file.size,
          index: index === 0 ? 'main' : (index + 1).toString()
        });
        reader.onerror = reject;
        reader.readAsDataURL(file);
      }))
    );
  };

  const handleRemoveImage = (index) => {
    if (images[index] instanceof File) {
      URL.revokeObjectURL(imagePreviews[index]);
    }
    setImages(images.filter((_, i) => i !== index));
    setImagePreviews(imagePreviews.filter((_, i) => i !== index));
  };

  const handleImageReorder = (fromIndex, toIndex) => {
    const newImages = [...images];
    const newPreviews = [...imagePreviews];
    [newImages[fromIndex], newImages[toIndex]] = [newImages[toIndex], newImages[fromIndex]];
    [newPreviews[fromIndex], newPreviews[toIndex]] = [newPreviews[toIndex], newPreviews[fromIndex]];
    setImages(newImages);
    setImagePreviews(newPreviews);
  };

  const addProperty = () => {
    if (properties.length >= 10) {
      setError(`Maximum 10 properties allowed`);
      return;
    }
    setProperties([...properties, { property_name: '', property_value: '' }]);
  };

  const removeProperty = (index) => {
    setProperties(properties.filter((_, i) => i !== index));
  };

  const updateProperty = (index, field, value) => {
    const newProperties = [...properties];
    newProperties[index][field] = value;
    setProperties(newProperties);
  };

  const validateProperties = () => {
    const propertyNames = new Set();
    for (let i = 0; i < properties.length; i++) {
      const prop = properties[i];
      if (!prop.property_name.trim() || !prop.property_value.trim()) {
        throw new Error(`Property ${i + 1}: Both name and value are required`);
      }
      if (prop.property_name.length > 50 || prop.property_value.length > 50) {
        throw new Error(`Property ${i + 1}: Name and value must be 50 characters or less`);
      }
      const lowerCaseName = prop.property_name.trim().toLowerCase();
      if (propertyNames.has(lowerCaseName)) {
        throw new Error('Property names must be unique');
      }
      propertyNames.add(lowerCaseName);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (!user) {
      setError('You must be logged in to create or update an item.');
      setLoading(false);
      return;
    }

    try {
      if (!formData.title.trim()) throw new Error('Title is required');
      if (!formData.description.trim()) throw new Error('Description is required');
      if (!formData.brand.trim()) throw new Error('Brand is required');
      if (!formData.category_id) throw new Error('Category is required');

      const price = parseFloat(formData.price);
      if (isNaN(price) || price < 0) throw new Error('Valid price is required');
      if (!item && images.length === 0) throw new Error('At least one image is required');

      if (images.length > 0) {
        validateImages(images);
        validateDescription(formData.description, images);
      }

      validateProperties();

      const itemData = {
        store_id: storeProfile.id,
        title: formData.title.trim(),
        description: formData.description.trim(),
        price: parseFloat(formData.price) || 0,
        stock: parseInt(formData.stock) || 0,
        brand: formData.brand.trim(),
        category_id: formData.category_id, // Add category_id to payload
        discount_percentage: parseInt(formData.discount_percentage) || 0,
        shipping_price: formData.free_shipping ? 0 : (parseFloat(formData.shipping_price) || 0),
        properties: properties.filter(p => p.property_name.trim() && p.property_value.trim())
      };

      let response;
      if (item) {
        response = await axios.post(`/api/item/${item.id}/update`, itemData, {
          headers: { 'Authorization': `Bearer ${getAccessToken()}` }
        });
      } else {
        const processedImages = await processImages(images);
        const itemDataWithImages = { ...itemData, images: processedImages };
        response = await axios.post('/api/item/create', itemDataWithImages, {
          headers: {
            'Authorization': `Bearer ${getAccessToken()}`,
            'Content-Type': 'application/json'
          }
        });
        if (processedImages.length > 0) {
          setError('Item created! Images are being processed...');
          setTimeout(() => setError(''), 3000);
        }
      }

      onSave(response.data || response);
    } catch (error) {
      const errorMessage = error.response?.data?.error || error.message || 'An error occurred';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="item-form-overlay">
      <div className="item-form-container">
        <div className="item-form-header">
          <h2>{item ? 'Edit Item' : 'Add New Item'}</h2>
          <button className="close-btn" onClick={onCancel} disabled={loading}>×</button>
        </div>

        <form onSubmit={handleSubmit} className="item-form">
          {error && <div className="error-message">{error}</div>}

          <div className="form-group">
            <label htmlFor="title">Title *</label>
            <input
              type="text"
              id="title"
              name="title"
              value={formData.title}
              onChange={handleInputChange}
              placeholder="Enter item title"
              required
              disabled={loading}
            />
          </div>

          <div className="form-group">
            <label htmlFor="description">Description *</label>
            <textarea
              id="description"
              name="description"
              value={formData.description}
              onChange={handleInputChange}
              placeholder="Enter item description..."
              rows={4}
              required
              disabled={loading}
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="price">Price *</label>
              <input
                type="text"
                id="price"
                name="price"
                value={formData.price}
                onChange={handleInputChange}
                placeholder="0.00"
                required
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <label htmlFor="stock">Stock Quantity</label>
              <input
                type="text"
                id="stock"
                name="stock"
                value={formData.stock}
                onChange={handleInputChange}
                placeholder="Enter stock quantity"
                disabled={loading}
              />
            </div>
          </div>
          
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="brand">Brand *</label>
              <input
                type="text"
                id="brand"
                name="brand"
                value={formData.brand}
                onChange={handleInputChange}
                placeholder="Enter item brand"
                required
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <label htmlFor="category_id">Category *</label>
              <select
                id="category_id"
                name="category_id"
                value={formData.category_id}
                onChange={handleInputChange}
                required
                disabled={loading || categoriesLoading}
              >
                <option value="" disabled>
                  {categoriesLoading ? 'Loading categories...' : 'Select a category'}
                </option>
                {!categoriesLoading && categories.length === 0 && (
                  <option value="" disabled>No categories found</option>
                )}
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {formatCategoryName(cat.name)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="discount_percentage">Discount</label>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <input
                type="range"
                id="discount_percentage"
                name="discount_percentage"
                min={0}
                max={90}
                step={10}
                value={formData.discount_percentage}
                onChange={handleInputChange}
                disabled={loading}
                style={{ flex: 1 }}
              />
              <div className="discount-preview" style={{ minWidth: 90, textAlign: 'right' }}>
                {Number(formData.discount_percentage) > 0 ? (
                  <span className={`discount-tag discount-${formData.discount_percentage}`}>
                    {formData.discount_percentage}% Off
                  </span>
                ) : (
                  <span style={{ color: '#6b7280' }}>No discount</span>
                )}
              </div>
            </div>
          </div>

          <div className="form-group">
            <label>Shipping</label>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox"
                  name="free_shipping"
                  checked={formData.free_shipping}
                  onChange={(e) => setFormData(prev => ({ ...prev, free_shipping: e.target.checked }))}
                  disabled={loading}
                />
                Free shipping
              </label>
              <input
                type="text"
                name="shipping_price"
                value={formData.shipping_price}
                onChange={handleInputChange}
                placeholder="Shipping price"
                disabled={loading || formData.free_shipping}
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="images">Images (Max 4 images, 1MB each) *</label>
            <input
              type="file"
              id="images"
              multiple
              accept="image/*"
              onChange={handleImageChange}
              disabled={loading}
            />
          </div>

          {imagePreviews.length > 0 && (
            <div className="image-previews">
              <label>Image Previews (drag to reorder)</label>
              <div className="image-grid">
                {imagePreviews.map((preview, index) => (
                  <div key={index} className="image-preview">
                    <img src={preview} alt={`Preview ${index + 1}`} />
                    <div className="image-controls">
                      <span className="image-label">
                        {index === 0 ? 'Main' : `+${index}`}
                      </span>
                      <button
                        type="button"
                        className="remove-image-btn"
                        onClick={() => handleRemoveImage(index)}
                        disabled={loading}
                      >
                        ×
                      </button>
                    </div>
                    {index > 0 && (
                      <button
                        type="button"
                        className="move-up-btn"
                        onClick={() => handleImageReorder(index, index - 1)}
                        disabled={loading}
                      >
                        ↑
                      </button>
                    )}
                    {index < imagePreviews.length - 1 && (
                      <button
                        type="button"
                        className="move-down-btn"
                        onClick={() => handleImageReorder(index, index + 1)}
                        disabled={loading}
                      >
                        ↓
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="form-group">
            <div className="properties-header">
              <label>Properties (Max 10)</label>
              <button
                type="button"
                className="add-property-btn"
                onClick={addProperty}
                disabled={loading || properties.length >= 10}
              >
                + Add Property
              </button>
            </div>
            <small className="form-help">
              Add properties for your item (like Color: Red, Size: L...)
            </small>

            {properties.length > 0 && (
              <div className="properties-list">
                {properties.map((property, index) => (
                  <div key={index} className="property-item">
                    <div className="property-inputs">
                      <input
                        type="text"
                        placeholder="Property name"
                        value={property.property_name}
                        onChange={(e) => updateProperty(index, 'property_name', e.target.value)}
                        disabled={loading}
                        maxLength={50}
                      />
                      <input
                        type="text"
                        placeholder="Property value"
                        value={property.property_value}
                        onChange={(e) => updateProperty(index, 'property_value', e.target.value)}
                        disabled={loading}
                        maxLength={50}
                      />
                    </div>
                    <button
                      type="button"
                      className="remove-property-btn"
                      onClick={() => removeProperty(index)}
                      disabled={loading}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="form-actions">
            <button type="button" className="cancel-btn" onClick={onCancel} disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="save-btn" disabled={loading}>
              {loading ? 'Saving...' : (item ? 'Update Item' : 'Create Item')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ItemForm;
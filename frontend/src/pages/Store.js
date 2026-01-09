import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ImageUploadService from '../services/imageUpload';
import './Store.css';
import ItemCard from '../components/ItemCard';


const Store = () => {
  const { storeId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  
  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isOwner, setIsOwner] = useState(false);
  
  // Product form state
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productForm, setProductForm] = useState({
    title: '',
    description: '',
    stock: 0,
    images: []
  });
  
  // Image upload state
  const [selectedImages, setSelectedImages] = useState([]);
  const [imagePreviewUrls, setImagePreviewUrls] = useState([]);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    fetchStoreData();
    fetchStoreProducts();
  }, [storeId]);

  const fetchStoreData = async () => {
    try {
      // Fetch store data without authentication (public endpoint)
      const response = await fetch(`/api/store/${storeId}`);
      
      if (response.ok) {
        const data = await response.json();
        setStore(data);
        
        // Check if current user is the store owner
        // Since store conversion uses user ID as store ID
        if (user && user.id === data.id) {
          setIsOwner(true);
        }
      } else {
        setError('Store not found');
      }
    } catch (error) {
      setError('Failed to load store information');
    }
  };

  const fetchStoreProducts = async () => {
    try {
      // Use public endpoint to get items by store ID
      const response = await fetch(`/api/item/store/${storeId}/items`);
      
      if (response.ok) {
        const data = await response.json();
        setProducts(data.items || []);
      } else {
        console.error('Failed to load store products');
        setProducts([]);
      }
    } catch (error) {
      console.error('Error loading products:', error);
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  const handleProductInputChange = (e) => {
    setProductForm({
      ...productForm,
      [e.target.name]: e.target.value
    });
  };

  const handleImageSelect = (e) => {
    const files = Array.from(e.target.files);
    
    // Use the ImageUploadService for validation
    const validation = ImageUploadService.validateImages(files);
    
    if (!validation.valid) {
      setError(validation.errors.join(', '));
      return;
    }
    
    setSelectedImages(files);
    
    // Create preview URLs
    const previewUrls = files.map(file => URL.createObjectURL(file));
    setImagePreviewUrls(previewUrls);
    setError('');
  };

  const handleImageReorder = (fromIndex, toIndex) => {
    const newImages = [...selectedImages];
    const newPreviews = [...imagePreviewUrls];
    
    // Swap images
    [newImages[fromIndex], newImages[toIndex]] = [newImages[toIndex], newImages[fromIndex]];
    [newPreviews[fromIndex], newPreviews[toIndex]] = [newPreviews[toIndex], newPreviews[fromIndex]];
    
    setSelectedImages(newImages);
    setImagePreviewUrls(newPreviews);
  };

  const removeImage = (index) => {
    const newImages = selectedImages.filter((_, i) => i !== index);
    const newPreviews = imagePreviewUrls.filter((_, i) => i !== index);
    
    // Revoke the URL to free memory
    URL.revokeObjectURL(imagePreviewUrls[index]);
    
    setSelectedImages(newImages);
    setImagePreviewUrls(newPreviews);
  };

  const uploadImages = async (itemId) => {
    if (selectedImages.length === 0) return [];
    
    setIsUploading(true);
    
    try {
      const uploadedUrls = await ImageUploadService.uploadItemImages(selectedImages, itemId);
      return uploadedUrls;
    } catch (error) {
      throw new Error(`Failed to upload images: ${error.message}`);
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    setError('');

    if (!productForm.title || !productForm.description) {
      setError('Product title and description are required');
      return;
    }

    if (selectedImages.length === 0) {
      setError('At least one image is required');
      return;
    }

    try {
      // First create the item with placeholder image URLs
      const mainImageUrl = `http://localhost:3800/images/items/temp/main.png`;
      const additionalImages = selectedImages.slice(1).map((_, index) => 
        `http://localhost:3800/images/items/temp/${index + 2}.png`
      );

      const response = await fetch('/api/item/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          title: productForm.title,
          description: productForm.description,
          stock: parseInt(productForm.stock) || 0,
          main_image_url: mainImageUrl,
          additional_images: additionalImages
        })
      });

      if (response.ok) {
        const newProduct = await response.json();
        const itemId = newProduct.item.id;
        
        // Upload images and update the item with actual URLs
        try {
          await uploadImages(itemId);
          
          // Refresh the products list
          await fetchStoreProducts();
          
          // Reset form
          setProductForm({
            title: '',
            description: '',
            stock: 0,
            images: []
          });
          setSelectedImages([]);
          setImagePreviewUrls([]);
          setShowAddProduct(false);
        } catch (uploadError) {
          setError('Item created but failed to upload images. Please edit the item to add images.');
          // Still refresh products to show the created item
          await fetchStoreProducts();
        }
      } else {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to add product');
      }
    } catch (error) {
      setError('An unexpected error occurred');
    }
  };

  const handleEditProduct = (product) => {
    setEditingProduct(product);
    setProductForm({
      title: product.title,
      description: product.description,
      stock: product.stock,
      images: []
    });
    setSelectedImages([]);
    setImagePreviewUrls([]);
    setShowAddProduct(true);
  };

  const handleUpdateProduct = async (e) => {
    e.preventDefault();
    setError('');

    if (!productForm.title || !productForm.description) {
      setError('Product title and description are required');
      return;
    }

    try {
      let updateData = {
        title: productForm.title,
        description: productForm.description,
        stock: parseInt(productForm.stock) || 0
      };

      // If new images are selected, upload them first
      if (selectedImages.length > 0) {
        const uploadedImageUrls = await uploadImages(editingProduct.id);
        if (uploadedImageUrls.length > 0) {
          updateData.main_image_url = uploadedImageUrls[0];
          updateData.additional_images = uploadedImageUrls.slice(1);
        }
      }

      const response = await fetch(`/api/item/${editingProduct.id}/update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(updateData)
      });

      if (response.ok) {
        // Refresh the products list
        await fetchStoreProducts();
        
        // Reset form
        setProductForm({
          title: '',
          description: '',
          stock: 0,
          images: []
        });
        setSelectedImages([]);
        setImagePreviewUrls([]);
        setEditingProduct(null);
        setShowAddProduct(false);
      } else {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to update product');
      }
    } catch (error) {
      setError('An unexpected error occurred');
    }
  };

  const handleDeleteProduct = async (productId) => {
    if (!window.confirm('Are you sure you want to delete this product?')) {
      return;
    }

    try {
      const response = await fetch(`/api/item/${productId}/delete`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (response.ok) {
        setProducts(products.filter(p => p.id !== productId));
      } else {
        setError('Failed to delete product');
      }
    } catch (error) {
      setError('An unexpected error occurred');
    }
  };

  const resetForm = () => {
    setProductForm({
      title: '',
      description: '',
      stock: 0,
      images: []
    });
    setSelectedImages([]);
    setImagePreviewUrls([]);
    setEditingProduct(null);
    setShowAddProduct(false);
    setError('');
  };

  // Function to get store image URL
  const getStoreImageUrl = () => {
    if (store?.id) {
      return `/nfs/images/stores/${store.id}.png`;
    }
    return '/nfs/images/stores/default.png';
  };

  // Function to handle image load error
  const handleStoreImageError = (e) => {
    e.target.src = '/nfs/images/stores/default.png';
  };

  if (loading) {
    return (
      <div className="store-container">
        <div className="loading">Loading store...</div>
      </div>
    );
  }

  if (error && !store) {
    return (
      <div className="store-container">
        <div className="error-message">{error}</div>
      </div>
    );
  }

  return (
    <div className="store-container">
      <div className="store-header">
        <div className="store-image">
          <img 
            src={getStoreImageUrl()} 
            alt="Store" 
            onError={handleStoreImageError}
          />
        </div>
        <div className="store-details">
          <h1>{store?.name}</h1>
          <p className="store-created">
            Created: {store?.created_at ? new Date(store.created_at).toLocaleDateString('en-GB') : 'Recently'}
          </p>
        </div>
        
        {isOwner && (
          <div className="store-actions">
            <button 
              onClick={() => setShowAddProduct(true)}
              className="btn btn-primary"
            >
              Add Product
            </button>
          </div>
        )}
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="products-section">
        <div className="section-header">
          <h2>Products ({products.length})</h2>
        </div>

        {products.length === 0 ? (
          <div className="empty-state">
            <h3>No products yet</h3>
            <p>{isOwner ? 'Add your first product to get started!' : 'This store hasn\'t added any products yet.'}</p>
          </div>
        ) : (
          <div className="products-grid">
            {products.map(product => (
              <ItemCard
                key={product.id}
                item={product}
                isEditable={isOwner}
                onEdit={handleEditProduct}
                onDelete={handleDeleteProduct}
                showQuickAdd={!isOwner}
              />
            ))}
          </div>
        )}
      </div>

      {showAddProduct && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h3>{editingProduct ? 'Edit Product' : 'Add New Product'}</h3>
              <button 
                onClick={resetForm}
                className="modal-close"
              >
                ×
              </button>
            </div>
            
            <div className="modal-content">
              <form onSubmit={editingProduct ? handleUpdateProduct : handleAddProduct} className="product-form">
                <div className="form-group">
                  <label htmlFor="title">Product Title *</label>
                  <input
                    type="text"
                    id="title"
                    name="title"
                    value={productForm.title}
                    onChange={handleProductInputChange}
                    required
                    placeholder="Enter product title"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="description">Description *</label>
                  <textarea
                    id="description"
                    name="description"
                    value={productForm.description}
                    onChange={handleProductInputChange}
                    required
                    placeholder="Describe your product..."
                    rows="4"
                  />
                  <small className="form-text">
                    Description including images must be smaller than 4MB
                  </small>
                </div>

                <div className="form-group">
                  <label htmlFor="stock">Stock Quantity</label>
                  <input
                    type="number"
                    id="stock"
                    name="stock"
                    value={productForm.stock}
                    onChange={handleProductInputChange}
                    min="0"
                    placeholder="0"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="images">Product Images {!editingProduct && '*'}</label>
                  <input
                    type="file"
                    id="images"
                    accept="image/*"
                    multiple
                    onChange={handleImageSelect}
                    className="file-input"
                  />
                  <small className="form-text">
                    Select up to 4 images. Each image must be smaller than 1MB. 
                    {!editingProduct && ' At least one image is required.'}
                  </small>
                </div>

                {imagePreviewUrls.length > 0 && (
                  <div className="image-preview-container">
                    <h4>Image Preview</h4>
                    <div className="image-previews">
                      {imagePreviewUrls.map((url, index) => (
                        <div key={index} className="image-preview">
                          <img src={url} alt={`Preview ${index + 1}`} />
                          <div className="image-controls">
                            <span className="image-label">
                              {index === 0 ? 'Main' : `${index + 1}`}
                            </span>
                            <div className="image-actions">
                              {index > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleImageReorder(index, index - 1)}
                                  className="btn-icon"
                                  title="Move up"
                                >
                                  ↑
                                </button>
                              )}
                              {index < imagePreviewUrls.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleImageReorder(index, index + 1)}
                                  className="btn-icon"
                                  title="Move down"
                                >
                                  ↓
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeImage(index)}
                                className="btn-icon btn-danger"
                                title="Remove"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {isUploading && (
                  <div className="upload-progress">
                    <div className="progress-bar">
                      <div 
                        className="progress-fill" 
                        style={{ width: `${uploadProgress}%` }}
                      ></div>
                    </div>
                    <p>Uploading images... {Math.round(uploadProgress)}%</p>
                  </div>
                )}
              </form>
            </div>

            <div className="modal-actions">
              <button 
                onClick={editingProduct ? handleUpdateProduct : handleAddProduct}
                className="btn btn-primary"
                disabled={isUploading}
              >
                {isUploading ? 'Uploading...' : (editingProduct ? 'Update Product' : 'Add Product')}
              </button>
              <button 
                onClick={resetForm}
                className="btn btn-secondary"
                disabled={isUploading}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Store;

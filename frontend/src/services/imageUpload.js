// Image upload service for handling NFS image uploads
class ImageUploadService {
  constructor() {
    this.baseUrl = '/api/upload';
  }

  /**
   * Upload item images to NFS
   * @param {File[]} images - Array of image files
   * @param {string} itemId - UUID of the item
   * @returns {Promise<string[]>} Array of image URLs
   */
  async uploadItemImages(images, itemId) {
    const uploadedUrls = [];
    
    for (let i = 0; i < images.length; i++) {
      const file = images[i];
      const imageIndex = i === 0 ? 'main' : (i + 1).toString();
      
      try {
        const url = await this.uploadSingleImage(file, itemId, imageIndex);
        uploadedUrls.push(url);
      } catch (error) {
        throw new Error(`Failed to upload image ${i + 1}: ${error.message}`);
      }
    }
    
    return uploadedUrls;
  }

  /**
   * Upload a single image file via upload microservice
   * @param {File} file - Image file
   * @param {string} itemId - UUID of the item
   * @param {string} imageIndex - Index of the image ('main', '2', '3', '4')
   * @returns {Promise<string>} Image URL
   */
  async uploadSingleImage(file, itemId, imageIndex) {
    // Validate file size (max 1MB)
    if (file.size > 1024 * 1024) {
      throw new Error('Image must be smaller than 1MB');
    }

    // Validate file type
    if (!file.type.startsWith('image/')) {
      throw new Error('File must be an image');
    }

    const formData = new FormData();
    formData.append('image', file);
    formData.append('itemId', itemId);
    formData.append('imageIndex', imageIndex);

    // Use upload microservice through API gateway with authentication
    const response = await fetch(`${this.baseUrl}/item-image`, {
      method: 'POST',
      body: formData
      // Note: Don't set Content-Type header when using FormData - browser sets it automatically with boundary
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Failed to upload image');
    }

    const data = await response.json();
    return data.imageUrl;
  }

  /**
   * Upload store image to NFS via upload microservice
   * @param {File} imageFile - Image file
   * @param {string} storeId - UUID of the store
   * @returns {Promise<string>} Image URL
   */
  async uploadStoreImage(imageFile, storeId) {
    // Validate file size (max 1MB)
    if (imageFile.size > 1024 * 1024) {
      throw new Error('Image must be smaller than 1MB');
    }

    // Validate file type
    if (!imageFile.type.startsWith('image/')) {
      throw new Error('File must be an image');
    }

    const formData = new FormData();
    formData.append('image', imageFile);

    // Use upload microservice through API gateway with authentication
    // Store ID is extracted from JWT token by the upload service
    const response = await fetch(`${this.baseUrl}/store-image`, {
      method: 'POST',
      body: formData
      // Note: Don't set Content-Type header when using FormData - browser sets it automatically with boundary
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || 'Failed to upload store image');
    }

    const data = await response.json();
    return data.imageUrl || this.getStoreImageUrl(storeId);
  }

  /**
   * Get store image URL
   * @param {string} storeId - UUID of the store
   * @returns {string} Store image URL
   */
  getStoreImageUrl(storeId) {
    return `/nfs/images/stores/${storeId}.png`;
  }

  /**
   * Get item image URL from item and store IDs (matches upload service structure)
   * @param {string} storeId - UUID of the store
   * @param {string} itemId - UUID of the item
   * @returns {string} Item image URL
   */
  getItemImageUrl(storeId, itemId) {
    return `/nfs/images/items/${storeId}/${itemId}.png`;
  }

  /**
   * Validate image files before upload
   * @param {FileList|File[]} files - Image files to validate
   * @returns {Object} Validation result
   */
  validateImages(files) {
    const fileArray = Array.from(files);
    const errors = [];

    // Check file count
    if (fileArray.length === 0) {
      errors.push('At least one image is required');
    }
    
    if (fileArray.length > 4) {
      errors.push('Maximum 4 images allowed');
    }

    // Check individual file sizes and types
    const maxSize = 1024 * 1024; // 1MB
    fileArray.forEach((file, index) => {
      if (file.size > maxSize) {
        errors.push(`Image ${index + 1} (${file.name}) is larger than 1MB`);
      }
      
      if (!file.type.startsWith('image/')) {
        errors.push(`File ${index + 1} (${file.name}) is not an image`);
      }
    });

    // Check total size (approximate check for description + images < 4MB)
    const totalImageSize = fileArray.reduce((sum, file) => sum + file.size, 0);
    if (totalImageSize > 3.5 * 1024 * 1024) { // Leave some room for description text
      errors.push('Total image size is too large. Please choose smaller images.');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Validate a single store image file
   * @param {File} file - Image file to validate
   * @returns {Object} Validation result
   */
  validateStoreImage(file) {
    const errors = [];
    const maxSize = 1024 * 1024; // 1MB

    if (!file) {
      errors.push('Image file is required');
      return { valid: false, errors };
    }

    if (file.size > maxSize) {
      errors.push('Image must be smaller than 1MB');
    }
    
    if (!file.type.startsWith('image/')) {
      errors.push('File must be an image');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }
}

export default new ImageUploadService();

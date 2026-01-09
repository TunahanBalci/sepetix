import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
// FIX: Import useSearchParams to read and write URL query parameters
import { useSearchParams } from 'react-router-dom';
import { itemAPI } from '../services/api';
import ItemCard from '../components/ItemCard';

import './Products.css';

// --- Helper Hooks and Components (No changes here) ---

const useDebounce = (value, delay) => {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const handler = setTimeout(() => { setDebouncedValue(value); }, delay);
    return () => { clearTimeout(handler); };
  }, [value, delay]);
  return debouncedValue;
};

const useOutsideClick = (ref, callback) => {
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (ref.current && !ref.current.contains(event.target)) {
                callback();
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, [ref, callback]);
};

const MultiSelectDropdown = ({ options, selected, onChange, placeholder = "Select Brands" }) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef(null);
    useOutsideClick(dropdownRef, () => setIsOpen(false));

    const handleSelect = (option) => {
        const newSelected = selected.includes(option)
            ? selected.filter(item => item !== option)
            : [...selected, option];
        onChange(newSelected);
    };

    const displayValue = selected.length > 0 ? `${selected.length} selected` : placeholder;

    return (
        <div className="multi-select-dropdown" ref={dropdownRef}>
            <div className="dropdown-header" onClick={() => setIsOpen(!isOpen)}>
                <span>{displayValue}</span>
                <span className={`arrow ${isOpen ? 'up' : 'down'}`}></span>
            </div>
            {isOpen && (
                <div className="dropdown-list">
                    {options.map(option => (
                        <label key={option} className="dropdown-item">
                            <input
                                type="checkbox"
                                checked={selected.includes(option)}
                                onChange={() => handleSelect(option)}
                            />
                            {option}
                        </label>
                    ))}
                </div>
            )}
        </div>
    );
};

const CategoryMenu = ({ categories, selectedCategoryId, onCategoryChange }) => {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const menuRef = useRef(null);
    useOutsideClick(menuRef, () => setIsMenuOpen(false));
    
    const colorPalette = ['#FFADAD', '#FFD6A5', '#FDFFB6', '#CAFFBF', '#9BF6FF', '#A0C4FF', '#BDB2FF', '#FFC6FF'];

    const categoryColors = useMemo(() => {
        const colors = {};
        categories.forEach(cat => {
            let hash = 0;
            for (let i = 0; i < cat.name.length; i++) {
                hash = cat.name.charCodeAt(i) + ((hash << 5) - hash);
            }
            colors[cat.id] = colorPalette[Math.abs(hash % colorPalette.length)];
        });
        return colors;
    }, [categories]);

    const handleSelectCategory = (categoryId) => {
        onCategoryChange(categoryId);
        setIsMenuOpen(false);
    };

    const selectedCategory = categories.find(c => c.id === selectedCategoryId);
    const buttonText = selectedCategory ? formatCategoryName(selectedCategory.name) : 'All Categories';

    return (
        <div className="category-menu-container" ref={menuRef}>
            <button className="category-menu-button" onClick={() => setIsMenuOpen(!isMenuOpen)}>
                {buttonText}
                <svg className={`chevron ${isMenuOpen ? 'open' : ''}`} width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M6 9L12 15L18 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
            </button>
            <div className={`category-dropdown-panel ${isMenuOpen ? 'open' : ''}`}>
                <div className="category-grid">
                    <button className={`category-item ${!selectedCategoryId ? 'active' : ''}`} onClick={() => handleSelectCategory('')} style={{ backgroundColor: !selectedCategoryId ? '#667eea' : '#f1f1f1' }}>
                        All Categories
                    </button>
                    {categories.map(cat => (
                        <button key={cat.id} className={`category-item ${selectedCategoryId === cat.id ? 'active' : ''}`} onClick={() => handleSelectCategory(cat.id)} style={{ backgroundColor: selectedCategoryId === cat.id ? '#667eea' : categoryColors[cat.id] }}>
                            {formatCategoryName(cat.name)}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};

const formatCategoryName = (name) => {
    if (!name) return '';
    return name.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
};

// --- Main Products Component ---

const Products = () => {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [allBrands, setAllBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // FIX: Initialize useSearchParams hook
  const [searchParams, setSearchParams] = useSearchParams();

  const initialFilterState = {
    brands: [],
    priceRange: { min: '', max: '' },
    discount: '',
    lowStock: false,
  };

  const [stagedFilters, setStagedFilters] = useState(initialFilterState);
  const [activeFilters, setActiveFilters] = useState({
      ...initialFilterState,
      category: '', // This will be populated from the URL
      sortBy: 'newest',
  });

  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 500);

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const [catRes, brandRes] = await Promise.all([
          itemAPI.getCategories(),
          itemAPI.getBrands()
        ]);
        setCategories(catRes.data || []);
        setAllBrands(brandRes.data || []);
      } catch (err) {
        setError("Failed to load filter options.");
        console.error(err);
      }
    };
    fetchInitialData();
  }, []);

  // FIX: Add a new useEffect to sync the URL category with the component's state
  useEffect(() => {
    // Wait until categories are loaded
    if (categories.length > 0) {
      const categoryNameFromUrl = searchParams.get('category');
      if (categoryNameFromUrl) {
        const matchedCategory = categories.find(cat => cat.name === categoryNameFromUrl);
        // If a matching category is found, update the active filter state
        if (matchedCategory && activeFilters.category !== matchedCategory.id) {
          setActiveFilters(prev => ({ ...prev, category: matchedCategory.id }));
        }
      }
    }
  }, [categories, searchParams, activeFilters.category]);


  const fetchProducts = useCallback(async (filtersToApply) => {
    setLoading(true);
    setError('');
    try {
      const params = {
        limit: 50,
        sort: filtersToApply.sortBy,
        ...(filtersToApply.category && { category_id: filtersToApply.category }),
        ...(filtersToApply.brands.length > 0 && { brands: filtersToApply.brands.join(',') }),
        ...(filtersToApply.priceRange.min && { price_min: filtersToApply.priceRange.min }),
        ...(filtersToApply.priceRange.max && { price_max: filtersToApply.priceRange.max }),
        ...(filtersToApply.discount && { discount_min: filtersToApply.discount }),
        ...(filtersToApply.lowStock && { low_stock: 'true' }),
      };
      const res = await itemAPI.getItems(params);
      setProducts(res.data.items || []);
    } catch (err) {
      setError('Failed to load products. Please try again.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const searchOrFilter = async () => {
        setLoading(true);
        setError('');
        try {
            let res;
            if (debouncedSearch) {
                res = await itemAPI.getItems({ search: debouncedSearch, limit: 50 });
            } else {
                return;
            }
            setProducts(res.data.items || []);
        } catch (err) {
            setError('Failed to perform search.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    if (debouncedSearch) {
        searchOrFilter();
    } else {
        fetchProducts(activeFilters);
    }
  }, [debouncedSearch, activeFilters, fetchProducts]);


  const handleStagedFilterChange = (filterName, value) => {
    setStagedFilters(prev => ({ ...prev, [filterName]: value }));
  };
  
  const handleApplyFilters = () => {
    setActiveFilters(prev => ({
        ...prev,
        ...stagedFilters,
    }));
  };

  const handleClearFilters = () => {
    setStagedFilters(initialFilterState);
    setActiveFilters(prev => ({
        ...initialFilterState,
        category: prev.category,
        sortBy: prev.sortBy,
    }));
  };

  // FIX: Update handleCategoryChange to modify the URL search params
  const handleCategoryChange = (categoryId) => {
      setActiveFilters(prev => ({ ...prev, category: categoryId }));
      
      // Update the URL to reflect the category change
      const newSearchParams = new URLSearchParams(searchParams);
      if (categoryId) {
          const category = categories.find(c => c.id === categoryId);
          if (category) {
              newSearchParams.set('category', category.name);
          }
      } else {
          newSearchParams.delete('category');
      }
      // Use { replace: true } to avoid adding a new entry to browser history for filters
      setSearchParams(newSearchParams, { replace: true });
  };

  const handleSortChange = (sortValue) => {
      setActiveFilters(prev => ({ ...prev, sortBy: sortValue }));
  };

  const discountOptions = [10, 25, 50, 70];

  return (
    <div className="products-page-container">
      <aside className="products-sidebar">
        <h3>Filters</h3>
        
        <div className="filter-group">
          <h4>Brand</h4>
          <MultiSelectDropdown
            options={allBrands}
            selected={stagedFilters.brands}
            onChange={(selectedBrands) => handleStagedFilterChange('brands', selectedBrands)}
          />
        </div>

        <div className="filter-group">
          <h4>Price Range</h4>
          <div className="price-inputs">
            <input type="number" placeholder="Min" min="0" value={stagedFilters.priceRange.min} onChange={e => handleStagedFilterChange('priceRange', { ...stagedFilters.priceRange, min: e.target.value })} />
            <span>-</span>
            <input type="number" placeholder="Max" min="0" value={stagedFilters.priceRange.max} onChange={e => handleStagedFilterChange('priceRange', { ...stagedFilters.priceRange, max: e.target.value })} />
          </div>
        </div>

        <div className="filter-group">
          <h4>Discount</h4>
          {discountOptions.map(d => (
            <label key={d}><input type="radio" name="discount" value={d} checked={stagedFilters.discount === d.toString()} onChange={e => handleStagedFilterChange('discount', e.target.value)} /> {d}% or more</label>
          ))}
          {stagedFilters.discount && <button className="clear-filter-btn" onClick={() => handleStagedFilterChange('discount', '')}>Clear</button>}
        </div>

        <div className="filter-group">
          <h4>Stock</h4>
          <label><input type="checkbox" checked={stagedFilters.lowStock} onChange={e => handleStagedFilterChange('lowStock', e.target.checked)} /> Show low stock only</label>
        </div>

        <div className="sidebar-actions">
            <button className="apply-filters-btn" onClick={handleApplyFilters}>Apply Filters</button>
            <button className="clear-all-btn" onClick={handleClearFilters}>Clear Filters</button>
        </div>
      </aside>

      <main className="products-main-content">
        <div className="products-top-bar">
          <div className="search-container">
            <input type="text" placeholder="Search by product title..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
          </div>
          <select value={activeFilters.sortBy} onChange={e => handleSortChange(e.target.value)}>
            <option value="newest">Sort: Newest</option>
            <option value="price_asc">Sort: Price Low to High</option>
            <option value="price_desc">Sort: Price High to Low</option>
          </select>
        </div>

        <CategoryMenu 
            categories={categories}
            selectedCategoryId={activeFilters.category}
            onCategoryChange={handleCategoryChange}
        />
        
        {loading && <div className="loading">Loading products...</div>}
        {error && <div className="error-message">{error}</div>}
        {!loading && !error && (
          products.length > 0 ? (
            <div className="products-grid">
              {products.map(product => <ItemCard key={product.id} item={product} showQuickAdd={true} />)}
            </div>
          ) : (
            <div className="empty-state"><h3>No products found</h3><p>Try adjusting your search or filter criteria.</p></div>
          )
        )}
      </main>
    </div>
  );
};

export default Products;

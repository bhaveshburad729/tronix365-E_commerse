import React from 'react';
import { SlidersHorizontal, Check, ChevronDown } from 'lucide-react';

const ProductFilter = ({
    categories,
    selectedCategory,
    setSelectedCategory,
    priceRange,
    setPriceRange,
    sortBy,
    setSortBy,
    showInStockOnly,
    setShowInStockOnly,
    isMobile = false,
}) => {
    return (
        <div
            className={`bg-stage border border-hairline rounded-xl p-5 sm:p-6 ${
                isMobile ? '' : 'sticky top-24'
            }`}
        >
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-hairline">
                <div className="flex items-center gap-2 text-ink">
                    <SlidersHorizontal size={18} className="text-brand" />
                    <h3 className="font-display font-semibold text-base">Filters</h3>
                </div>
                {(selectedCategory !== 'All' || priceRange < 10000 || sortBy || showInStockOnly) && (
                    <button
                        type="button"
                        onClick={() => {
                            setSelectedCategory('All');
                            setPriceRange(10000);
                            setSortBy('');
                            setShowInStockOnly(false);
                        }}
                        className="text-xs font-medium text-brand hover:underline cursor-pointer"
                    >
                        Reset
                    </button>
                )}
            </div>

            {/* Categories */}
            <div className="mb-7">
                <h4 className="font-mono text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-3">
                    Categories
                </h4>
                <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
                    <button
                        type="button"
                        onClick={() => setSelectedCategory('All')}
                        className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                            selectedCategory === 'All'
                                ? 'bg-ink text-white font-medium'
                                : 'text-ink-muted hover:text-ink hover:bg-paper'
                        }`}
                    >
                        All Categories
                    </button>
                    {categories.map((category) => (
                        <button
                            type="button"
                            key={category}
                            onClick={() => setSelectedCategory(category)}
                            className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors capitalize cursor-pointer ${
                                selectedCategory === category
                                    ? 'bg-ink text-white font-medium'
                                    : 'text-ink-muted hover:text-ink hover:bg-paper'
                            }`}
                        >
                            {category}
                        </button>
                    ))}
                </div>
            </div>

            {/* Price Range */}
            <div className="mb-7 pt-5 border-t border-hairline">
                <div className="flex justify-between items-center mb-3">
                    <h4 className="font-mono text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                        Max Price
                    </h4>
                    <span className="font-mono text-xs font-bold text-ink bg-paper px-2 py-0.5 rounded border border-hairline tabular-nums">
                        ₹0 – ₹{priceRange}
                    </span>
                </div>
                <input
                    type="range"
                    min="0"
                    max="10000"
                    step="100"
                    value={priceRange}
                    onChange={(e) => setPriceRange(Number(e.target.value))}
                    aria-label="Maximum price filter"
                    className="w-full h-1.5 bg-hairline rounded-lg appearance-none cursor-pointer accent-brand"
                />
            </div>

            {/* Sort By */}
            <div className="mb-7 pt-5 border-t border-hairline">
                <label
                    htmlFor={isMobile ? 'shop-sort-mobile' : 'shop-sort-desktop'}
                    className="block font-mono text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-3"
                >
                    Sort By
                </label>
                <div className="relative">
                    <select
                        id={isMobile ? 'shop-sort-mobile' : 'shop-sort-desktop'}
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        className="w-full appearance-none bg-paper border border-hairline rounded-lg px-3.5 py-2.5 pr-9 text-sm text-ink font-medium focus:border-brand focus:bg-stage outline-none transition-colors cursor-pointer"
                    >
                        <option value="">Default</option>
                        <option value="price_asc">Price: Low to High</option>
                        <option value="price_desc">Price: High to Low</option>
                        <option value="name_asc">Name: A to Z</option>
                    </select>
                    <ChevronDown
                        size={16}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
                    />
                </div>
            </div>

            {/* Availability */}
            <div className="pt-5 border-t border-hairline">
                <h4 className="font-mono text-[11px] font-bold text-ink-muted uppercase tracking-wider mb-3">
                    Availability
                </h4>
                <label className="flex items-center gap-3 cursor-pointer group select-none">
                    <div
                        className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
                            showInStockOnly
                                ? 'bg-brand border-brand'
                                : 'bg-stage border-slate-300 group-hover:border-ink'
                        }`}
                    >
                        {showInStockOnly && <Check size={13} className="text-white" />}
                    </div>
                    <input
                        type="checkbox"
                        checked={showInStockOnly}
                        onChange={() => setShowInStockOnly(!showInStockOnly)}
                        className="sr-only"
                    />
                    <span className={`text-sm ${showInStockOnly ? 'text-ink font-medium' : 'text-ink-muted group-hover:text-ink'}`}>
                        In Stock Only
                    </span>
                </label>
            </div>
        </div>
    );
};

export default ProductFilter;

import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { Trash2, Plus, Minus, ArrowRight, ShoppingBag, Truck, Zap, Store } from 'lucide-react';
import { motion } from 'framer-motion';
import { getImageUrl } from '../utils/imageUtils';
import { calculateTaxAndTotals, formatCurrency, formatPrice } from '../utils/priceUtils';
import { trackViewCart } from '../utils/analytics';

/**
 * Resilient Cart Quantity Stepper:
 * - Allows full backspacing and clearing without snapping back to 1.
 * - Supports typing multi-digit numbers (e.g. 22, 55).
 * - Enforces minimum 1 and maximum stock limit.
 * - Debounces rapid typing commits to avoid unnecessary API round-trips.
 * - Sanitizes on blur, Enter key, and button clicks.
 */
const CartQuantityStepper = ({
    value,
    min = 1,
    max = 9999,
    onCommit,
    disabled = false,
    label = 'quantity'
}) => {
    const [localVal, setLocalVal] = useState(String(value ?? 1));
    const debounceTimerRef = useRef(null);

    // Keep local string in sync if external value changes (e.g. initial load, cart refresh)
    useEffect(() => {
        setLocalVal(String(value ?? 1));
    }, [value]);

    useEffect(() => {
        return () => {
            if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        };
    }, []);

    const commit = (num) => {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        const safeMin = Math.max(1, min);
        const safeMax = Math.max(safeMin, max);
        const clamped = Math.min(safeMax, Math.max(safeMin, num));
        setLocalVal(String(clamped));
        if (clamped !== value) {
            onCommit(clamped);
        }
    };

    const handleInputChange = (e) => {
        const raw = e.target.value;
        // 1. Allow full backspace to empty string so user can type new numbers cleanly
        if (raw === '') {
            if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
            setLocalVal('');
            return;
        }

        // 2. Reject non-digits (+, -, e, ., symbols)
        if (!/^\d+$/.test(raw)) return;

        // 3. Normalize leading zero (e.g. "05" -> "5")
        const normalized = raw.length > 1 && raw.startsWith('0')
            ? String(parseInt(raw, 10))
            : raw;

        setLocalVal(normalized);

        const parsed = parseInt(normalized, 10);
        if (isNaN(parsed)) return;

        const safeMax = Math.max(min, max);
        if (parsed > safeMax) {
            toast.error(`Only ${safeMax} items available in stock`, { id: `stock-limit-${label}` });
            setLocalVal(String(safeMax));
            if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
            onCommit(safeMax);
            return;
        }

        if (parsed >= min) {
            if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = setTimeout(() => {
                onCommit(parsed);
            }, 350);
        }
    };

    const handleBlur = () => {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        const parsed = parseInt(localVal, 10);
        if (localVal === '' || isNaN(parsed) || parsed < min) {
            commit(min);
        } else {
            commit(parsed);
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') {
            e.currentTarget.blur();
        }
    };

    const handleDecrement = () => {
        const current = parseInt(localVal, 10) || value || min;
        if (current > min) {
            commit(current - 1);
        }
    };

    const handleIncrement = () => {
        const current = parseInt(localVal, 10) || value || min;
        const safeMax = Math.max(min, max);
        if (current < safeMax) {
            commit(current + 1);
        } else {
            toast.error(`Only ${safeMax} items available in stock`, { id: `stock-limit-${label}` });
        }
    };

    const currentNum = parseInt(localVal, 10) || value || min;
    const safeMax = Math.max(min, max);
    const isAtMin = currentNum <= min;
    const isAtMax = currentNum >= safeMax;

    return (
        <div className="flex items-center gap-1 bg-paper rounded-lg p-0.5 border border-hairline">
            <button
                type="button"
                onClick={handleDecrement}
                disabled={disabled || isAtMin}
                className={`w-8 h-8 min-w-[32px] rounded-md flex items-center justify-center transition-colors ${
                    disabled || isAtMin
                        ? 'text-slate-300 cursor-not-allowed'
                        : 'text-ink hover:bg-stage cursor-pointer'
                }`}
                aria-label={`Decrease ${label}`}
            >
                <Minus size={14} />
            </button>
            <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                disabled={disabled}
                value={localVal}
                onChange={handleInputChange}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
                className="w-12 py-1 text-center text-ink font-mono font-bold text-sm bg-transparent border-x border-hairline focus:outline-none focus:bg-stage tabular-nums"
                aria-label={`Cart ${label}`}
            />
            <button
                type="button"
                onClick={handleIncrement}
                disabled={disabled || isAtMax}
                className={`w-8 h-8 min-w-[32px] rounded-md flex items-center justify-center transition-colors ${
                    disabled || isAtMax
                        ? 'text-slate-300 cursor-not-allowed'
                        : 'text-ink hover:bg-stage cursor-pointer'
                }`}
                aria-label={`Increase ${label}`}
            >
                <Plus size={14} />
            </button>
        </div>
    );
};

const Cart = () => {
    const {
        cartItems,
        removeFromCart,
        updateQuantity,
        removeBundle,
        updateBundleQuantity,
        toggleBundleSelection,
        cartTotal,
        subtotal,
        bundleDiscounts,
        clearCart,
        toggleSelection,
        selectAll,
        selectedCount,
        cartWarnings,
        clearCartWarnings
    } = useCart();
    const { isAuthenticated } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [recoveryBanner, setRecoveryBanner] = useState(null);
    const hasTrackedViewCartRef = useRef(false);

    useEffect(() => {
        if (!hasTrackedViewCartRef.current && cartItems.length > 0) {
            hasTrackedViewCartRef.current = true;
            trackViewCart(cartItems, cartTotal);
        }
    }, [cartItems, cartTotal]);

    useEffect(() => {
        const searchParams = new URLSearchParams(location.search);
        if (searchParams.get('recovered') === 'true') {
            setRecoveryBanner(true);
            toast.success(`Welcome back! Your cart items are saved and ready for checkout.`, {
                duration: 5000,
                icon: '🛒'
            });
        }
    }, [location.search]);

    // ── Shipping Options ──────────────────────────────────────────────────────
    const SHIPPING_OPTIONS = [
        {
            id: 'express',
            label: 'Express Shipping',
            desc: '2 to 5 Working Days (Below 2Kg)',
            cost: 149,
            icon: Zap,
        },
        {
            id: 'surface',
            label: 'Surface Shipping',
            desc: '4 to 7 Working Days',
            cost: 69,
            icon: Truck,
        },
        {
            id: 'pickup',
            label: 'Store Pickup (Pune Office)',
            desc: 'Collect directly from our Pune office',
            cost: 0,
            icon: Store,
        },
    ];

    // Default to surface; restore from session if user navigated back
    const [selectedShipping, setSelectedShipping] = useState(() => {
        try {
            return sessionStorage.getItem('tronix_shipping') || 'surface';
        } catch { return 'surface'; }
    });

    const handleShippingChange = (id) => {
        setSelectedShipping(id);
        try { sessionStorage.setItem('tronix_shipping', id); } catch {}
    };

    const activeShipping = SHIPPING_OPTIONS.find(o => o.id === selectedShipping) || SHIPPING_OPTIONS[1];

    const standaloneItems = cartItems.filter(item => !item.bundle_id);
    const bundleGroups = cartItems.filter(item => item.bundle_id).reduce((acc, item) => {
        if (!acc[item.bundle_id]) {
            acc[item.bundle_id] = {
                id: item.bundle_id,
                bundle_name: item.bundle?.name || 'Product Bundle',
                original_price: item.bundle?.original_price || 0,
                bundle_price: item.bundle?.bundle_price || 0,
                quantity: item.quantity,
                selected: item.selected !== false,
                items: []
            };
        }
        acc[item.bundle_id].items.push(item);
        return acc;
    }, {});

    const handleCheckout = () => {
        if (!isAuthenticated) {
            toast.error('Please login to proceed to checkout');
            navigate('/login', { state: { from: '/checkout' } });
            return;
        }
        if (selectedCount === 0) {
            toast.error('Please select at least one item to checkout');
            return;
        }
        // Persist chosen shipping so Checkout page can pre-select it
        try { sessionStorage.setItem('tronix_shipping', selectedShipping); } catch {}
        navigate('/checkout');
    };

    const allSelected = cartItems.length > 0 && cartItems.every(item => item.selected !== false);

    return (
        <div className="min-h-screen pt-20 sm:pt-24 pb-32 lg:pb-16 px-4 sm:px-6 lg:px-8 bg-paper text-ink">
            <div className="max-w-7xl mx-auto">
                <div className="pb-6 mb-8 border-b border-hairline flex items-end justify-between gap-4">
                    <div>
                        <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-[-0.02em] text-ink">
                            Shopping Cart
                        </h1>
                        <p className="text-sm text-ink-muted mt-1">
                            Review selected components, quantities, and shipping before checkout.
                        </p>
                    </div>
                    {cartItems.length > 0 && (
                        <button
                            type="button"
                            onClick={clearCart}
                            className="text-xs font-medium text-red-600 hover:underline cursor-pointer"
                        >
                            Clear Cart
                        </button>
                    )}
                </div>

                {recoveryBanner && (
                    <div className="mb-6 p-4 rounded-xl bg-stage border border-brand/30 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <ShoppingBag size={18} className="text-brand shrink-0" />
                            <div>
                                <p className="text-ink font-semibold text-sm">Welcome back to your cart</p>
                                <p className="text-xs text-ink-muted">
                                    Your items are saved and ready for checkout.
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setRecoveryBanner(false)}
                            className="text-ink-muted hover:text-ink text-xs px-2.5 py-1 rounded-md border border-hairline cursor-pointer transition-colors"
                        >
                            Dismiss
                        </button>
                    </div>
                )}

                {cartWarnings && cartWarnings.length > 0 && (
                    <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start justify-between gap-3">
                        <div>
                            <h4 className="font-semibold text-sm text-amber-950">Cart Update Notification</h4>
                            {cartWarnings.map((warning, idx) => (
                                <p key={idx} className="text-xs text-amber-800 mt-0.5">{warning}</p>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={clearCartWarnings}
                            className="text-amber-800 hover:text-amber-950 text-xs px-2.5 py-1 rounded-md border border-amber-200 cursor-pointer transition-colors"
                        >
                            Dismiss
                        </button>
                    </div>
                )}

                {cartItems.length === 0 ? (
                    <div className="bg-stage border border-hairline rounded-xl py-16 px-6 text-center max-w-xl mx-auto">
                        <ShoppingBag size={36} className="mx-auto text-ink-muted mb-4" />
                        <h2 className="font-display text-xl font-semibold text-ink">Your cart is empty</h2>
                        <p className="text-sm text-ink-muted mt-1.5 mb-6">
                            Add microcontrollers, sensors, or modules from the catalog to get started.
                        </p>
                        <Link
                            to="/shop"
                            className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 rounded-lg bg-ink hover:bg-brand text-white text-sm font-medium transition-colors"
                        >
                            <span>Browse Components</span>
                            <ArrowRight size={16} />
                        </Link>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">
                        {/* Cart Items List */}
                        <div className="lg:col-span-2 space-y-3">
                            {/* Select All Header */}
                            <div className="bg-stage border border-hairline rounded-xl p-4 flex items-center justify-between gap-4">
                                <label className="flex items-center gap-3 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={allSelected}
                                        onChange={(e) => selectAll(e.target.checked)}
                                        className="w-4 h-4 accent-brand rounded cursor-pointer"
                                    />
                                    <span className="text-sm font-medium text-ink">
                                        Select All ({cartItems.length} {cartItems.length === 1 ? 'item' : 'items'})
                                    </span>
                                </label>
                                <span className="font-mono text-xs text-ink-muted">
                                    {selectedCount} selected
                                </span>
                            </div>

                            {standaloneItems.map((item) => (
                                <motion.div
                                    key={item.cart_item_id || item.id}
                                    layout
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.98 }}
                                    className={`bg-stage border ${item.selected !== false ? 'border-ink/30' : 'border-hairline'} rounded-xl p-3.5 sm:p-4 flex gap-3 sm:gap-4 items-start sm:items-center transition-colors`}
                                >
                                    <input
                                        type="checkbox"
                                        checked={item.selected !== false}
                                        onChange={() => toggleSelection(item.cart_item_id || item.id)}
                                        className="w-4 h-4 accent-brand rounded cursor-pointer shrink-0 mt-1 sm:mt-0"
                                        aria-label={`Select ${item.title}`}
                                    />

                                    <div className="w-16 h-16 sm:w-20 sm:h-20 bg-paper border border-hairline rounded-lg flex items-center justify-center p-2 shrink-0">
                                        <img
                                            src={getImageUrl(item.image)}
                                            alt={item.title}
                                            className={`max-w-full max-h-full object-contain mix-blend-multiply ${item.selected === false ? 'opacity-40 grayscale' : ''}`}
                                        />
                                    </div>

                                    <div className="flex flex-col sm:flex-row flex-1 min-w-0 sm:items-center gap-3 sm:gap-4">
                                        <div className="flex-1 min-w-0">
                                            <h3 className={`font-display font-medium text-sm sm:text-base line-clamp-2 sm:truncate ${item.selected === false ? 'text-ink-muted' : 'text-ink'}`}>
                                                {item.title}
                                            </h3>
                                            <p className="text-xs text-ink-muted mt-0.5">{item.category}</p>
                                            <div className={`font-mono mt-1.5 text-sm sm:text-base font-bold tabular-nums ${item.selected === false ? 'text-ink-muted' : 'text-ink'}`}>
                                                ₹{formatPrice(item.price)}
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-5 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-hairline w-full sm:w-auto">
                                            <CartQuantityStepper
                                                value={item.quantity}
                                                min={1}
                                                max={typeof item.stock === 'number' && item.stock > 0 ? item.stock : 9999}
                                                onCommit={(newQty) => updateQuantity(item.cart_item_id || item.id, newQty)}
                                                label="item quantity"
                                            />

                                            <button
                                                type="button"
                                                onClick={() => removeFromCart(item.cart_item_id || item.id)}
                                                className="w-9 h-9 flex items-center justify-center rounded-lg text-ink-muted hover:text-red-600 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                                                aria-label="Remove item"
                                            >
                                                <Trash2 size={17} />
                                            </button>
                                        </div>
                                    </div>
                                </motion.div>
                            ))}

                            {Object.values(bundleGroups).map((group) => (
                                <motion.div
                                    key={`bundle-${group.id}`}
                                    layout
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.98 }}
                                    className={`bg-stage border ${group.selected ? 'border-brand/50' : 'border-hairline'} rounded-xl p-4 transition-colors`}
                                >
                                    <div className="flex gap-3 sm:gap-4 items-start">
                                        <input
                                            type="checkbox"
                                            checked={group.selected}
                                            onChange={() => toggleBundleSelection(group.id)}
                                            className="w-4 h-4 accent-brand rounded cursor-pointer shrink-0 mt-1"
                                        />

                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-start justify-between gap-4 mb-3">
                                                <div>
                                                    <span className="font-mono bg-brand text-white text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider inline-block mb-1">
                                                        Bundle Deal
                                                    </span>
                                                    <h3 className={`font-display font-semibold text-base sm:text-lg ${group.selected === false ? 'text-ink-muted' : 'text-ink'}`}>
                                                        {group.bundle_name}
                                                    </h3>
                                                </div>
                                                <div className="text-right font-mono tabular-nums">
                                                    <span className="text-xs text-ink-muted line-through block">₹{formatPrice(group.original_price)}</span>
                                                    <span className={`text-lg font-bold ${group.selected === false ? 'text-ink-muted' : 'text-ink'}`}>
                                                        ₹{formatPrice(group.bundle_price)}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap gap-2 mb-4">
                                                {group.items.map((bi) => (
                                                    <div key={bi.cart_item_id || bi.id} className="flex items-center gap-2 bg-paper rounded-lg p-1.5 pr-3 border border-hairline">
                                                        <div className="w-7 h-7 rounded bg-stage flex items-center justify-center p-1">
                                                            <img src={getImageUrl(bi.image)} alt={bi.title} className={`max-w-full max-h-full object-contain mix-blend-multiply ${group.selected === false ? 'opacity-40 grayscale' : ''}`} />
                                                        </div>
                                                        <span className={`text-xs font-medium ${group.selected === false ? 'text-ink-muted' : 'text-ink'}`}>{bi.title}</span>
                                                    </div>
                                                ))}
                                            </div>

                                            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
                                                <div className="flex items-center gap-3">
                                                    {(() => {
                                                        const maxBundleStock = group.items.length > 0
                                                            ? Math.min(...group.items.map((bi) => (typeof bi.stock === 'number' && bi.stock >= 0 ? bi.stock : 9999)))
                                                            : 9999;
                                                        return (
                                                            <CartQuantityStepper
                                                                value={group.quantity}
                                                                min={1}
                                                                max={maxBundleStock}
                                                                onCommit={(newQty) => updateBundleQuantity(group.id, newQty)}
                                                                label="bundle quantity"
                                                            />
                                                        );
                                                    })()}
                                                    <span className="text-xs text-ink-muted">Applies to all bundle items</span>
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => removeBundle(group.id)}
                                                    className="px-2.5 py-1.5 rounded-lg text-ink-muted hover:text-red-600 hover:bg-red-50 transition-colors flex items-center gap-1.5 text-xs font-medium cursor-pointer"
                                                    aria-label="Remove bundle"
                                                >
                                                    <Trash2 size={14} />
                                                    <span>Remove Bundle</span>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </motion.div>
                            ))}
                        </div>

                        {/* Order Summary */}
                        <div className="lg:col-span-1">
                            <div className="bg-stage border border-hairline rounded-xl p-6 sticky top-24">
                                <h2 className="font-display font-semibold text-lg text-ink mb-5 pb-4 border-b border-hairline">
                                    Order Summary
                                </h2>

                                <div className="space-y-2.5 mb-4 pb-4 border-b border-hairline text-sm">
                                    <div className="flex justify-between text-ink-muted">
                                        <span>Subtotal ({selectedCount} items)</span>
                                        <span className="font-mono font-medium text-ink tabular-nums">₹{formatCurrency(cartTotal)}</span>
                                    </div>
                                    {bundleDiscounts > 0 && (
                                        <div className="flex justify-between text-emerald-700 font-medium">
                                            <span>Bundle Savings</span>
                                            <span className="font-mono tabular-nums">- ₹{formatCurrency(bundleDiscounts)}</span>
                                        </div>
                                    )}
                                </div>

                                {/* Shipping Options */}
                                <div className="mb-4 pb-4 border-b border-hairline">
                                    <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-3">
                                        Shipping
                                    </p>
                                    <div className="space-y-2">
                                        {SHIPPING_OPTIONS.map((opt) => {
                                            const Icon = opt.icon;
                                            const isActive = selectedShipping === opt.id;
                                            return (
                                                <label
                                                    key={opt.id}
                                                    className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                                                        isActive
                                                            ? 'border-brand bg-brand/5'
                                                            : 'border-hairline hover:border-ink/30 bg-paper/50'
                                                    }`}
                                                >
                                                    <input
                                                        type="radio"
                                                        name="cart_shipping"
                                                        value={opt.id}
                                                        checked={isActive}
                                                        onChange={() => handleShippingChange(opt.id)}
                                                        className="accent-brand mt-0.5 shrink-0"
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center gap-1.5">
                                                            <Icon size={13} className={isActive ? 'text-brand' : 'text-ink-muted'} />
                                                            <span className="text-sm font-medium text-ink">
                                                                {opt.label}
                                                            </span>
                                                        </div>
                                                        <p className="text-xs text-ink-muted mt-0.5">{opt.desc}</p>
                                                    </div>
                                                    <span className={`font-mono text-xs font-bold shrink-0 ${
                                                        opt.cost === 0 ? 'text-emerald-700' : 'text-ink'
                                                    }`}>
                                                        {opt.cost === 0 ? 'FREE' : `₹${formatPrice(opt.cost)}`}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* CGST + SGST Breakdown */}
                                {(() => {
                                    const { cgst, sgst, grandTotal } = calculateTaxAndTotals(cartTotal, activeShipping.cost);
                                    return (
                                        <>
                                            <div className="space-y-2 mb-4 pb-4 border-b border-hairline text-sm">
                                                <div className="flex justify-between text-ink-muted">
                                                    <span>CGST (9%)</span>
                                                    <span className="font-mono text-ink tabular-nums">₹{formatCurrency(cgst)}</span>
                                                </div>
                                                <div className="flex justify-between text-ink-muted">
                                                    <span>SGST (9%)</span>
                                                    <span className="font-mono text-ink tabular-nums">₹{formatCurrency(sgst)}</span>
                                                </div>
                                                {activeShipping.cost > 0 && (
                                                    <div className="flex justify-between text-ink-muted">
                                                        <span>Shipping ({activeShipping.label})</span>
                                                        <span className="font-mono text-ink tabular-nums">₹{formatPrice(activeShipping.cost)}</span>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex justify-between items-baseline text-base font-bold text-ink mb-6">
                                                <span>Total</span>
                                                <span className="font-mono text-xl text-ink tabular-nums">₹{formatCurrency(grandTotal)}</span>
                                            </div>
                                        </>
                                    );
                                })()}

                                <button
                                    type="button"
                                    onClick={handleCheckout}
                                    disabled={selectedCount === 0}
                                    className={`w-full min-h-[48px] font-semibold py-3 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm ${
                                        selectedCount === 0
                                            ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                            : 'bg-brand hover:bg-brand-hover text-white cursor-pointer'
                                    }`}
                                >
                                    <span>Proceed to Checkout</span>
                                    {selectedCount > 0 && <ArrowRight size={17} />}
                                </button>

                                <p className="text-center text-xs text-ink-muted mt-3">
                                    {selectedCount === 0 ? 'Select items to checkout' : 'Secure Checkout · 256-bit Encryption'}
                                </p>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Mobile Sticky Bottom Checkout Bar */}
            {cartItems.length > 0 && (
                <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-stage border-t border-hairline px-4 py-3 safe-area-bottom">
                    <div className="max-w-md mx-auto flex items-center justify-between gap-4">
                        <div className="min-w-0">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted font-semibold block">
                                {selectedCount} {selectedCount === 1 ? 'item' : 'items'} selected
                            </span>
                            <div className="font-mono text-lg font-bold text-ink leading-tight tabular-nums">
                                ₹{formatCurrency(calculateTaxAndTotals(cartTotal, activeShipping.cost).grandTotal)}
                            </div>
                            <span className="text-[10px] text-ink-muted">Incl. GST &amp; Shipping</span>
                        </div>

                        <button
                            type="button"
                            onClick={handleCheckout}
                            disabled={selectedCount === 0}
                            className={`flex-1 min-h-[44px] font-semibold py-3 px-5 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm ${
                                selectedCount === 0
                                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                    : 'bg-brand hover:bg-brand-hover text-white cursor-pointer'
                            }`}
                        >
                            <span>Checkout</span>
                            <ArrowRight size={16} />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Cart;

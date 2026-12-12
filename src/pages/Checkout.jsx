import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { motion } from 'framer-motion';
import { MapPin, CreditCard, ShieldCheck, Truck, ChevronRight, Loader, AlertCircle, Trash2, Zap, Store, Check, Plus, Home, Building, Warehouse, Edit2, Lock } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import client from '../api/client';
import { getImageUrl } from '../utils/imageUtils';
import ShippingMethodSelector from '../components/checkout/ShippingMethodSelector';
import CheckoutOrderSummary from '../components/checkout/CheckoutOrderSummary';
import { calculateTaxAndTotals, roundToTwo, formatPrice } from '../utils/priceUtils';
import { trackBeginCheckout } from '../utils/analytics';

const Checkout = () => {
    const { selectedItems, cartTotal, subtotal: cartSubtotal, bundleDiscounts, clearCart, syncCart, cartWarnings } = useCart();
    const { user, updateUserPhone } = useAuth();
    const lastSyncedCheckoutPhoneRef = useRef('');
    const [loading, setLoading] = useState(false);
    const [isPincodeLoading, setIsPincodeLoading] = useState(false);
    const [pincodeError, setPincodeError] = useState('');
    const [couponCode, setCouponCode] = useState('');
    const [appliedCoupon, setAppliedCoupon] = useState(null);
    const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
    const navigate = useNavigate();
    const hasTrackedBeginCheckoutRef = useRef(false);

    // ── Shipping Options ─────────────────────────────────────────
    const SHIPPING_OPTIONS = [
        { id: 'express', label: 'Express Shipping',        desc: '2 to 5 Working Days (Below 2Kg)', cost: 149, icon: Zap },
        { id: 'surface', label: 'Surface Shipping',        desc: '4 to 7 Working Days',            cost: 69,  icon: Truck },
        { id: 'pickup',  label: 'Store Pickup (Pune Office)', desc: 'Collect directly from our Pune office', cost: 0,   icon: Store },
    ];

    const [selectedShipping, setSelectedShipping] = useState(() => {
        try {
            return sessionStorage.getItem('tronix_shipping') || 'surface';
        } catch {
            return 'surface';
        }
    });

    const activeShipping = SHIPPING_OPTIONS.find(o => o.id === selectedShipping) || SHIPPING_OPTIONS[1];

    const standaloneItems = selectedItems.filter(item => !item.bundle_id);
    const bundleGroups = selectedItems.filter(item => item.bundle_id).reduce((acc, item) => {
        if (!acc[item.bundle_id]) {
            acc[item.bundle_id] = {
                id: item.bundle_id,
                bundle_name: item.bundle?.name || 'Product Bundle',
                original_price: item.bundle?.original_price || 0,
                bundle_price: item.bundle?.bundle_price || 0,
                quantity: item.quantity,
                items: []
            };
        }
        acc[item.bundle_id].items.push(item);
        return acc;
    }, {});

    // Redirect if no items selected
    useEffect(() => {
        if (selectedItems.length === 0) {
            toast.error("Please select items to checkout");
            navigate('/cart');
        }
    }, [selectedItems, navigate]);

    // Delivery & B2B GST Address State
    const [address, setAddress] = useState({
        fullName: '',
        email: '',
        mobile: '',
        pincode: '',
        addressLine: '',
        city: '',
        state: '',
        isGstInvoice: false,
        companyName: '',
        gstin: '',
        companyAddress: ''
    });

    const [savedAddresses, setSavedAddresses] = useState([]);
    const [selectedAddressId, setSelectedAddressId] = useState(null);
    const [loadingSavedAddresses, setLoadingSavedAddresses] = useState(false);
    const [saveThisAddress, setSaveThisAddress] = useState(true);
    const [showAddressForm, setShowAddressForm] = useState(false);

    // Auto-fill from logged-in user & fetch saved addresses
    useEffect(() => {
        // Rehydrate draft if present in sessionStorage
        try {
            const draftStr = sessionStorage.getItem('tronix_checkout_draft');
            if (draftStr) {
                const draft = JSON.parse(draftStr);
                if (draft.address) {
                    setAddress(prev => ({
                        ...prev,
                        ...draft.address,
                        fullName: user?.full_name || draft.address.fullName || prev.fullName,
                        email: user?.email || draft.address.email || prev.email
                    }));
                }
                if (draft.selectedShipping) {
                    setSelectedShipping(draft.selectedShipping);
                }
                if (draft.couponCode) {
                    setCouponCode(draft.couponCode);
                }
                if (user) {
                    sessionStorage.removeItem('tronix_checkout_draft');
                }
            }
        } catch (e) {
            console.error("Failed to restore checkout draft", e);
        }

        if (user) {
            setAddress(prev => ({
                ...prev,
                fullName: prev.fullName || user.full_name || user.name || '',
                email: prev.email || user.email || ''
            }));

            const fetchUserAddresses = async () => {
                setLoadingSavedAddresses(true);
                try {
                    const res = await client.get('/addresses');
                    const addrs = res.data || [];
                    setSavedAddresses(addrs);
                    if (addrs.length > 0) {
                        const def = addrs.find(a => a.is_default) || addrs[0];
                        setSelectedAddressId(def.id);
                        setAddress(prev => ({
                            ...prev,
                            fullName: def.full_name || prev.fullName,
                            mobile: def.phone || prev.mobile,
                            pincode: def.pincode || prev.pincode,
                            addressLine: def.address_line || prev.addressLine,
                            city: def.city || prev.city,
                            state: def.state || prev.state,
                            isGstInvoice: def.is_gst_invoice ? true : prev.isGstInvoice,
                            companyName: def.company_name || prev.companyName || '',
                            gstin: def.gstin || prev.gstin || '',
                            companyAddress: def.address_line || prev.companyAddress || ''
                        }));
                    } else {
                        setSelectedAddressId('new');
                        setShowAddressForm(true);
                    }
                } catch (err) {
                    console.error("Failed to load saved addresses:", err);
                    setSelectedAddressId('new');
                    setShowAddressForm(true);
                } finally {
                    setLoadingSavedAddresses(false);
                }
            };
            fetchUserAddresses();
        } else {
            setSelectedAddressId('new');
            setShowAddressForm(true);
        }
    }, [user]);

    const handleSelectSavedAddress = (addr) => {
        setSelectedAddressId(addr.id);
        setAddress(prev => ({
            ...prev,
            fullName: addr.full_name || prev.fullName,
            mobile: addr.phone || prev.mobile,
            pincode: addr.pincode || prev.pincode,
            addressLine: addr.address_line || prev.addressLine,
            city: addr.city || prev.city,
            state: addr.state || prev.state,
            isGstInvoice: addr.is_gst_invoice ? true : prev.isGstInvoice,
            companyName: addr.company_name || prev.companyName || '',
            gstin: addr.gstin || prev.gstin || '',
            companyAddress: addr.address_line || prev.companyAddress || ''
        }));
        toast.success(`Delivery address set to: ${addr.label || 'Saved Address'}`);
    };

    const handleSelectNewAddress = () => {
        setSelectedAddressId('new');
        setShowAddressForm(true);
        setAddress(prev => ({
            ...prev,
            fullName: user?.full_name || user?.name || '',
            mobile: '',
            pincode: '',
            addressLine: '',
            city: '',
            state: '',
            isGstInvoice: false,
            companyName: '',
            gstin: '',
            companyAddress: ''
        }));
    };

    const getAddressTypeIcon = (label) => {
        switch (label?.toLowerCase()) {
            case 'home': return <Home size={14} className="text-violet-400" />;
            case 'office': return <Building size={14} className="text-cyan-400" />;
            case 'warehouse': return <Warehouse size={14} className="text-emerald-400" />;
            default: return <MapPin size={14} className="text-pink-400" />;
        }
    };

    // Auto-fill city and state from PIN code
    useEffect(() => {
        const fetchPincodeDetails = async () => {
            if (address.pincode.length === 6) {
                setIsPincodeLoading(true);
                setPincodeError('');
                try {
                    const res = await fetch(`https://api.postalpincode.in/pincode/${address.pincode}`);
                    const data = await res.json();
                    
                    if (data[0].Status === "Success") {
                        const { District, State } = data[0].PostOffice[0];
                        setAddress(prev => ({
                            ...prev,
                            city: District,
                            state: State
                        }));
                        toast.success(`Location found: ${District}, ${State}`);
                    } else {
                        setPincodeError('Invalid PIN code');
                    }
                } catch (error) {
                    console.error("PIN lookup error:", error);
                    setPincodeError('Failed to fetch details');
                } finally {
                    setIsPincodeLoading(false);
                }
            } else if (address.pincode.length > 0 && address.pincode.length < 6) {
                setPincodeError(''); // Reset while typing
            }
        };

        const timer = setTimeout(() => {
            fetchPincodeDetails();
        }, 500); // Debounce to allow typing

        return () => clearTimeout(timer);
    }, [address.pincode]);

    const [paymentMethod, setPaymentMethod] = useState('payu');
    
    // Derived Totals
    const subtotal = roundToTwo(cartSubtotal); // Raw subtotal before bundle/coupon discounts
    const couponDiscount = appliedCoupon ? roundToTwo(appliedCoupon.discount_amount) : 0;
    const totalDiscount = roundToTwo((bundleDiscounts || 0) + couponDiscount);
    const taxableBase = Math.max(0, roundToTwo(subtotal - totalDiscount)); // base on which GST applies
    const { cgst, sgst, gst, grandTotal: totalAmount } = calculateTaxAndTotals(taxableBase, activeShipping.cost);

    useEffect(() => {
        if (!hasTrackedBeginCheckoutRef.current && selectedItems.length > 0) {
            hasTrackedBeginCheckoutRef.current = true;
            trackBeginCheckout({
                items: selectedItems,
                value: totalAmount,
                coupon: appliedCoupon?.code || '',
            });
        }
    }, [selectedItems, totalAmount, appliedCoupon?.code]);

    const handleApplyCoupon = async () => {
        if (!couponCode) return;
        setIsApplyingCoupon(true);
        try {
            const res = await client.post(`/apply-coupon?code=${couponCode}&cart_total=${subtotal}`);
            setAppliedCoupon(res.data);
            toast.success(`Coupon "${res.data.code}" applied! You saved ₹${res.data.discount_amount}`);
        } catch (err) {
            toast.error(err.response?.data?.detail || "Invalid coupon code");
            setAppliedCoupon(null);
        } finally {
            setIsApplyingCoupon(false);
        }
    };

    const handleInputChange = (e) => {
        setAddress({ ...address, [e.target.name]: e.target.value });
    };

    const syncCheckoutPhone = (rawPhone) => {
        if (!user || user.phone) return;
        const digits = String(rawPhone || '').replace(/\D/g, '');
        if (digits.length < 10 || lastSyncedCheckoutPhoneRef.current === digits) return;
        lastSyncedCheckoutPhoneRef.current = digits;
        updateUserPhone(rawPhone);
    };

    const handlePayment = async () => {
        // Basic Validation
        if (!address.fullName || !address.email || !address.mobile || !address.addressLine || !address.pincode) {
            toast.error("Please fill in all address details.");
            return;
        }

        // Email Validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(address.email)) {
            toast.error("Please enter a valid email address.");
            return;
        }

        // B2B GST Validation if requested
        if (address.isGstInvoice) {
            if (!address.companyName || !address.companyName.trim()) {
                toast.error("Please enter your Company / Business Name for GST Invoice.");
                return;
            }
            if (!address.gstin || address.gstin.trim().length !== 15) {
                toast.error("Please enter a valid 15-character GSTIN number.");
                return;
            }
        }

        // Enforce Mandatory Login before final payment and order placement
        if (!user) {
            try {
                sessionStorage.setItem('tronix_checkout_draft', JSON.stringify({
                    address,
                    selectedShipping,
                    couponCode: appliedCoupon?.code || couponCode
                }));
            } catch (err) {}

            toast((t) => (
                <div className="flex flex-col gap-1 py-0.5">
                    <div className="flex items-center gap-2 font-bold text-white text-sm">
                        <Lock size={15} className="text-yellow-400" />
                        <span>Login Required to Place Order</span>
                    </div>
                    <p className="text-xs text-gray-300">
                        Your delivery address has been saved. Please sign in or create an account to proceed with payment.
                    </p>
                </div>
            ), {
                duration: 4000,
                style: {
                    background: '#151522',
                    border: '1px solid rgba(234, 179, 8, 0.4)',
                    color: '#fff',
                }
            });

            navigate('/login?redirect=/checkout');
            return;
        }

        setLoading(true);
        try {
            // Auto-save address to user's address book if requested
            if (user && selectedAddressId === 'new' && saveThisAddress) {
                try {
                    await client.post('/addresses', {
                        label: 'Home',
                        full_name: address.fullName,
                        phone: address.mobile,
                        address_line: address.addressLine,
                        pincode: address.pincode,
                        city: address.city,
                        state: address.state,
                        is_default: savedAddresses.length === 0,
                        is_gst_invoice: address.isGstInvoice,
                        company_name: address.companyName || null,
                        gstin: address.gstin || null
                    });
                } catch (saveErr) {
                    console.warn("Could not auto-save address to book:", saveErr);
                }
            }

            const email = address.email || (user ? user.email : "guest@example.com");

            // 1. Get PayU params and hash from backend
            const response = await client.post('/payment/initiate', {
                amount: totalAmount,
                firstname: address.fullName,
                email: email,
                productinfo: `Order for ${selectedItems.length} items`,
                items: selectedItems.map(item => ({ 
                    product_id: item.id, 
                    quantity: item.quantity,
                    bundle_id: item.bundle_id
                })),
                phone: address.mobile,
                address_line: address.addressLine,
                city: address.city,
                state: address.state,
                pincode: address.pincode,
                coupon_code: appliedCoupon?.code || null,
                discount_amount: totalDiscount,
                is_gst_invoice: address.isGstInvoice,
                gstin: address.isGstInvoice ? address.gstin.trim().toUpperCase() : null,
                company_name: address.isGstInvoice ? address.companyName.trim() : null,
                company_address: address.isGstInvoice ? (address.companyAddress.trim() || address.addressLine) : null,
                gst_rate: 18.0,
                gst_amount: gst,
                subtotal_before_gst: taxableBase,
                shipping_method: activeShipping.id,
                shipping_cost: activeShipping.cost,
                bypass: false
            });

            const data = response.data;

            // 2. Create hidden form and submit to PayU
            const form = document.createElement('form');
            form.action = data.action;
            form.method = 'POST';

            const params = {
                key: data.key,
                txnid: data.txnid,
                amount: data.amount,
                productinfo: data.productinfo,
                firstname: data.firstname,
                email: data.email,
                phone: address.mobile,
                surl: data.surl,
                furl: data.furl,
                hash: data.hash
            };

            for (const key in params) {
                const input = document.createElement('input');
                input.type = 'hidden';
                input.name = key;
                input.value = params[key];
                form.appendChild(input);
            }

            document.body.appendChild(form);
            form.submit();

        } catch (error) {
            console.error('Checkout error:', error);
            const errorMsg = error.response?.data?.detail || 'Payment initiation failed. Try again.';
            toast.error(errorMsg, { duration: 5000 });
            if (syncCart) {
                try {
                    await syncCart();
                } catch (syncErr) {
                    console.error('Failed to re-sync cart:', syncErr);
                }
            }
            setLoading(false);
        }
    };

    if (selectedItems.length === 0) return null;

    return (
        <div className="min-h-screen pt-20 sm:pt-24 pb-32 lg:pb-16 px-4 sm:px-6 lg:px-8 bg-paper text-ink">
            <div className="max-w-7xl mx-auto">
                <div className="pb-6 mb-8 border-b border-hairline">
                    <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-[-0.02em] text-ink">
                        Checkout
                    </h1>
                    <p className="text-sm text-ink-muted mt-1">
                        Complete your delivery address, shipping preference, and secure payment.
                    </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
                    {/* LEFT COLUMN: Steps */}
                    <div className="lg:col-span-2 space-y-6">

                        {/* STEP 1: ADDRESS */}
                        <div className="bg-stage border border-hairline rounded-xl p-5 sm:p-6">
                            <div className="flex items-center justify-between mb-6 border-b border-hairline pb-4">
                                <div className="flex items-center gap-3">
                                    <span className="font-mono bg-ink text-white w-7 h-7 rounded-md flex items-center justify-center font-bold text-xs">1</span>
                                    <div>
                                        <h2 className="font-display text-lg font-semibold text-ink">Delivery Address</h2>
                                        {savedAddresses.length > 0 && (
                                            <p className="text-xs text-ink-muted">Choose from your saved addresses or enter a new one</p>
                                        )}
                                    </div>
                                </div>
                                {user && (
                                    <Link
                                        to="/dashboard"
                                        className="hidden sm:flex items-center gap-1 text-xs text-brand hover:underline font-medium"
                                    >
                                        <span>Manage Address Book</span>
                                        <ChevronRight size={14} />
                                    </Link>
                                )}
                            </div>

                            {/* Saved Addresses Quick Selector */}
                            {user && savedAddresses.length > 0 && (
                                <div className="mb-6 space-y-3">
                                    <label className="block font-mono text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                                        Deliver To Saved Address
                                    </label>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {savedAddresses.map((addr) => {
                                            const isSelected = selectedAddressId === addr.id;
                                            return (
                                                <div
                                                    key={addr.id}
                                                    onClick={() => handleSelectSavedAddress(addr)}
                                                    className={`p-4 rounded-lg border cursor-pointer transition-colors relative flex flex-col justify-between ${
                                                        isSelected
                                                            ? 'bg-brand/5 border-brand'
                                                            : 'bg-paper/50 border-hairline hover:border-ink/30'
                                                    }`}
                                                >
                                                    <div>
                                                        <div className="flex items-center justify-between gap-2 mb-2">
                                                            <span className="px-2 py-0.5 rounded bg-stage border border-hairline text-ink text-xs font-medium flex items-center gap-1">
                                                                {getAddressTypeIcon(addr.label)}
                                                                {addr.label || 'Home'}
                                                            </span>
                                                            <div className="flex items-center gap-1.5">
                                                                {addr.is_default && (
                                                                    <span className="font-mono text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                                                        Default
                                                                    </span>
                                                                )}
                                                                <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                                                    isSelected ? 'border-brand bg-brand' : 'border-slate-300'
                                                                }`}>
                                                                    {isSelected && <Check size={10} className="text-white stroke-[3]" />}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <p className="font-display font-semibold text-ink text-sm">{addr.full_name}</p>
                                                        <p className="font-mono text-xs text-ink-muted mt-0.5">{addr.phone}</p>
                                                        <p className="text-xs text-ink-muted mt-1 line-clamp-2 leading-relaxed">
                                                            {addr.address_line}, {addr.city}, {addr.state} - {addr.pincode}
                                                        </p>
                                                    </div>

                                                    {addr.is_gst_invoice && addr.gstin && (
                                                        <div className="mt-2 text-[11px] text-brand font-mono font-semibold">
                                                            GST: {addr.gstin}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}

                                        {/* Option to enter a brand new address */}
                                        <div
                                            onClick={handleSelectNewAddress}
                                            className={`p-4 rounded-lg border border-dashed cursor-pointer transition-colors flex flex-col items-center justify-center text-center min-h-[110px] ${
                                                selectedAddressId === 'new'
                                                    ? 'bg-brand/5 border-brand text-ink'
                                                    : 'bg-paper/40 border-slate-300 text-ink-muted hover:border-ink hover:text-ink'
                                            }`}
                                        >
                                            <div className="w-8 h-8 rounded-lg bg-stage border border-hairline flex items-center justify-center mb-1.5 text-brand">
                                                <Plus size={16} />
                                            </div>
                                            <span className="text-xs font-semibold">Enter A Different Address</span>
                                            <span className="text-[11px] text-ink-muted mt-0.5">Use new recipient or location</span>
                                        </div>
                                    </div>

                                    {selectedAddressId !== 'new' && (
                                        <div className="flex items-center justify-between pt-1">
                                            <button
                                                type="button"
                                                onClick={() => setShowAddressForm(!showAddressForm)}
                                                className="text-xs text-brand hover:underline transition-colors flex items-center gap-1 font-medium cursor-pointer"
                                            >
                                                <Edit2 size={12} />
                                                <span>{showAddressForm ? 'Hide address details form' : 'Review or modify details for this order'}</span>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Confirmation pill when saved address is active without expanded form */}
                            {selectedAddressId !== 'new' && !showAddressForm && savedAddresses.length > 0 && (
                                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between text-xs text-emerald-900 mb-2">
                                    <div className="flex items-center gap-2">
                                        <Check size={15} className="text-emerald-700 flex-shrink-0" />
                                        <span>
                                            Shipping to: <strong>{address.fullName}</strong> ({address.city} - {address.pincode})
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setShowAddressForm(true)}
                                        className="text-emerald-950 hover:underline font-semibold text-xs ml-2 cursor-pointer"
                                    >
                                        Edit Details
                                    </button>
                                </div>
                            )}

                            {/* Address Form */}
                            {(selectedAddressId === 'new' || savedAddresses.length === 0 || showAddressForm) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="md:col-span-2">
                                        <label className="block text-ink text-xs font-medium mb-1.5">Full Name</label>
                                        <input
                                            type="text" name="fullName" value={address.fullName} onChange={handleInputChange}
                                            autoComplete="name"
                                            className="w-full min-h-[42px] bg-paper border border-hairline rounded-lg px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:bg-stage outline-none transition-colors"
                                            placeholder="Full Name"
                                        />
                                    </div>
                                    <div className="md:col-span-2">
                                        <label className="block text-ink text-xs font-medium mb-1.5">Email Address</label>
                                        <input
                                            type="email" name="email" value={address.email} onChange={handleInputChange}
                                            autoComplete="email"
                                            className="w-full min-h-[42px] bg-paper border border-hairline rounded-lg px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:bg-stage outline-none transition-colors"
                                            placeholder="you@example.com"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-ink text-xs font-medium mb-1.5">Mobile Number</label>
                                        <input
                                            type="tel" name="mobile" value={address.mobile} onChange={handleInputChange}
                                            onBlur={(e) => syncCheckoutPhone(e.target.value)}
                                            autoComplete="tel"
                                            inputMode="numeric"
                                            pattern="[0-9]*"
                                            className="w-full min-h-[42px] bg-paper border border-hairline rounded-lg px-3.5 py-2.5 text-sm font-mono text-ink focus:border-brand focus:bg-stage outline-none transition-colors"
                                            placeholder="9876543210"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-ink text-xs font-medium mb-1.5">Pincode</label>
                                        <div className="relative">
                                            <input
                                                type="text" name="pincode" value={address.pincode} onChange={handleInputChange}
                                                maxLength={6}
                                                autoComplete="postal-code"
                                                inputMode="numeric"
                                                pattern="[0-9]*"
                                                className={`w-full min-h-[42px] bg-paper border ${pincodeError ? 'border-red-500' : 'border-hairline'} rounded-lg px-3.5 py-2.5 text-sm font-mono text-ink focus:border-brand focus:bg-stage outline-none transition-colors`}
                                                placeholder="411041"
                                            />
                                            {isPincodeLoading && (
                                                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                                    <Loader size={15} className="text-brand animate-spin" />
                                                </div>
                                            )}
                                        </div>
                                        {pincodeError && (
                                            <p className="text-red-600 text-xs mt-1 flex items-center gap-1">
                                                <AlertCircle size={12} /> {pincodeError}
                                            </p>
                                        )}
                                    </div>
                                    <div className="md:col-span-2">
                                        <label className="block text-ink text-xs font-medium mb-1.5">Flat, House no., Building, Company, Apartment</label>
                                        <input
                                            type="text" name="addressLine" value={address.addressLine} onChange={handleInputChange}
                                            autoComplete="street-address"
                                            className="w-full min-h-[42px] bg-paper border border-hairline rounded-lg px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:bg-stage outline-none transition-colors"
                                            placeholder="123 Innovation Tower"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-ink text-xs font-medium mb-1.5">City</label>
                                        <input
                                            type="text" name="city" value={address.city} onChange={handleInputChange}
                                            autoComplete="address-level2"
                                            className="w-full min-h-[42px] bg-paper border border-hairline rounded-lg px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:bg-stage outline-none transition-colors"
                                            placeholder="Pune"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-ink text-xs font-medium mb-1.5">State</label>
                                        <input
                                            type="text" name="state" value={address.state} onChange={handleInputChange}
                                            autoComplete="address-level1"
                                            className="w-full min-h-[42px] bg-paper border border-hairline rounded-lg px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:bg-stage outline-none transition-colors"
                                            placeholder="Maharashtra"
                                        />
                                    </div>

                                    {user && selectedAddressId === 'new' && (
                                        <div className="md:col-span-2 pt-1">
                                            <label className="flex items-center gap-2.5 cursor-pointer select-none bg-paper border border-hairline p-3 rounded-lg">
                                                <input
                                                    type="checkbox"
                                                    checked={saveThisAddress}
                                                    onChange={(e) => setSaveThisAddress(e.target.checked)}
                                                    className="w-4 h-4 rounded accent-brand cursor-pointer"
                                                />
                                                <span className="text-xs text-ink-muted">
                                                    Save this address to my Address Book for faster checkout on future orders
                                                </span>
                                            </label>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* GST & B2B Business Invoicing Option */}
                            <div className="pt-5 border-t border-hairline mt-5">
                                <label className={`flex items-start sm:items-center gap-3 p-4 rounded-lg border transition-colors cursor-pointer ${
                                    address.isGstInvoice
                                        ? 'bg-brand/5 border-brand'
                                        : 'bg-paper/50 border-hairline hover:border-ink/30'
                                }`}>
                                    <input
                                        type="checkbox"
                                        name="isGstInvoice"
                                        checked={address.isGstInvoice}
                                        onChange={(e) => setAddress({ ...address, isGstInvoice: e.target.checked })}
                                        className="mt-0.5 sm:mt-0 w-4 h-4 accent-brand rounded cursor-pointer flex-shrink-0"
                                    />
                                    <div className="flex-1">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <p className="text-sm font-semibold text-ink">
                                                I require a GST Invoice / B2B Company Billing
                                            </p>
                                            <span className="font-mono text-[10px] font-bold uppercase tracking-wider bg-stage text-brand px-2 py-0.5 rounded border border-brand/30">
                                                Claim 18% ITC
                                            </span>
                                        </div>
                                        <p className="text-xs text-ink-muted mt-0.5">
                                            Enter your company details and GSTIN to receive an official B2B Tax Invoice.
                                        </p>
                                    </div>
                                </label>

                                {address.isGstInvoice && (
                                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-4 bg-paper border border-hairline p-4 sm:p-5 rounded-lg">
                                        <div>
                                            <label className="block text-ink font-mono text-[11px] uppercase font-bold tracking-wider mb-1.5">
                                                Company / Business Name *
                                            </label>
                                            <input
                                                type="text"
                                                name="companyName"
                                                required
                                                value={address.companyName}
                                                onChange={handleInputChange}
                                                placeholder="e.g. Acme Technologies Pvt Ltd"
                                                className="w-full min-h-[40px] bg-stage border border-hairline rounded-lg px-3.5 py-2 text-ink focus:border-brand outline-none text-sm transition-colors"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-ink font-mono text-[11px] uppercase font-bold tracking-wider mb-1.5">
                                                GSTIN Number (15 Digits) *
                                            </label>
                                            <input
                                                type="text"
                                                name="gstin"
                                                required
                                                maxLength={15}
                                                value={address.gstin}
                                                onChange={(e) => setAddress({ ...address, gstin: e.target.value.toUpperCase() })}
                                                placeholder="e.g. 27AAAAA0000A1Z5"
                                                className="w-full min-h-[40px] bg-stage border border-hairline rounded-lg px-3.5 py-2 text-ink focus:border-brand outline-none font-mono text-sm tracking-wider uppercase transition-colors"
                                            />
                                        </div>
                                        <div className="md:col-span-2">
                                            <label className="block text-ink-muted text-xs mb-1.5">
                                                Registered Business Address (Optional — defaults to delivery address)
                                            </label>
                                            <input
                                                type="text"
                                                name="companyAddress"
                                                value={address.companyAddress}
                                                onChange={handleInputChange}
                                                placeholder="Registered Office Address (Leave blank to use delivery address)"
                                                className="w-full min-h-[40px] bg-stage border border-hairline rounded-lg px-3.5 py-2 text-ink focus:border-brand outline-none text-sm"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* STEP 2: SHIPPING METHOD */}
                        <ShippingMethodSelector
                            shippingOptions={SHIPPING_OPTIONS}
                            selectedShipping={selectedShipping}
                            setSelectedShipping={setSelectedShipping}
                        />

                        {/* STEP 3: PAYMENT */}
                        <div className="bg-stage border border-hairline rounded-xl p-5 sm:p-6">
                            <div className="flex items-center gap-3 mb-5 border-b border-hairline pb-4">
                                <span className="font-mono bg-ink text-white w-7 h-7 rounded-md flex items-center justify-center font-bold text-xs">3</span>
                                <h2 className="font-display text-lg font-semibold text-ink">Payment Method</h2>
                            </div>

                            <div className="space-y-3">
                                <label className={`flex items-start sm:items-center p-4 border rounded-lg cursor-pointer transition-colors ${paymentMethod === 'payu' ? 'border-brand bg-brand/5' : 'border-hairline hover:border-ink/30'}`}>
                                    <input
                                        type="radio" name="payment" value="payu"
                                        checked={paymentMethod === 'payu'} onChange={() => setPaymentMethod('payu')}
                                        className="mt-1 sm:mt-0 w-4 h-4 accent-brand cursor-pointer flex-shrink-0"
                                    />
                                    <div className="ml-3 sm:ml-4 flex-1">
                                        <div className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                                            <span className="text-sm sm:text-base">Online Payment (PayU)</span>
                                            <div className="flex flex-wrap gap-1.5">
                                                <span className="font-mono bg-paper border border-hairline px-2 py-0.5 rounded text-[10px] text-ink-muted font-medium">UPI</span>
                                                <span className="font-mono bg-paper border border-hairline px-2 py-0.5 rounded text-[10px] text-ink-muted font-medium">Cards</span>
                                                <span className="font-mono bg-paper border border-hairline px-2 py-0.5 rounded text-[10px] text-ink-muted font-medium">NetBanking</span>
                                                <span className="font-mono bg-paper border border-hairline px-2 py-0.5 rounded text-[10px] text-ink-muted font-medium">Wallets</span>
                                            </div>
                                        </div>
                                        <p className="text-xs text-ink-muted mt-1">
                                            Secure payment via UPI (GPay, PhonePe, Paytm), Credit/Debit Cards, or NetBanking
                                        </p>
                                    </div>
                                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-emerald-700 font-medium bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md flex-shrink-0 ml-2">
                                        <ShieldCheck size={15} />
                                        <span>Verified</span>
                                    </div>
                                </label>

                                <label className="flex items-center p-4 border rounded-lg cursor-not-allowed border-hairline bg-paper/50 opacity-50">
                                    <input type="radio" disabled className="w-4 h-4" />
                                    <div className="ml-4">
                                        <div className="font-medium text-sm text-ink-muted">Cash on Delivery</div>
                                        <p className="text-xs text-ink-muted">Currently unavailable for your location</p>
                                    </div>
                                </label>
                            </div>
                        </div>
                    </div>

                    {/* RIGHT COLUMN: Order Summary (Sticky) */}
                    <div className="lg:col-span-1">
                        <CheckoutOrderSummary
                            appliedCoupon={appliedCoupon}
                            setAppliedCoupon={setAppliedCoupon}
                            couponCode={couponCode}
                            setCouponCode={setCouponCode}
                            handleApplyCoupon={handleApplyCoupon}
                            isApplyingCoupon={isApplyingCoupon}
                            standaloneItems={standaloneItems}
                            bundleGroups={bundleGroups}
                            selectedItems={selectedItems}
                            subtotal={subtotal}
                            totalDiscount={totalDiscount}
                            cgst={cgst}
                            sgst={sgst}
                            activeShipping={activeShipping}
                            totalAmount={totalAmount}
                            user={user}
                            loading={loading}
                            handlePayment={handlePayment}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Checkout;

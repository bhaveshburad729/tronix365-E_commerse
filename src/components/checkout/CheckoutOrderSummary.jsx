import React from 'react';
import { ShieldCheck, Trash2, Lock, Loader, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { getImageUrl } from '../../utils/imageUtils';
import { formatCurrency, formatPrice } from '../../utils/priceUtils';

const CheckoutOrderSummary = ({
    appliedCoupon,
    setAppliedCoupon,
    couponCode,
    setCouponCode,
    handleApplyCoupon,
    isApplyingCoupon,
    standaloneItems,
    bundleGroups,
    selectedItems,
    subtotal,
    totalDiscount,
    cgst,
    sgst,
    activeShipping,
    totalAmount,
    user,
    loading,
    handlePayment,
}) => {
    return (
        <>
            {/* Desktop / Large Screen Summary Card */}
            <div className="bg-stage border border-hairline rounded-xl p-6 sticky top-24">
                <h3 className="font-display text-lg font-semibold text-ink mb-5 pb-4 border-b border-hairline">
                    Order Summary
                </h3>

                {/* Promo / Coupon Box */}
                <div className="mb-6">
                    <label htmlFor="checkout-promo-code" className="block font-mono text-ink-muted text-[11px] mb-2 uppercase tracking-wider font-bold">
                        Promo Code
                    </label>
                    {!appliedCoupon ? (
                        <div className="flex gap-2">
                            <input
                                id="checkout-promo-code"
                                type="text"
                                placeholder="Enter code"
                                value={couponCode}
                                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                                className="flex-1 min-h-[40px] bg-paper border border-hairline rounded-lg px-3.5 py-2 text-sm text-ink font-mono focus:border-brand focus:bg-stage outline-none transition-colors placeholder:text-ink-muted placeholder:font-sans"
                            />
                            <button
                                type="button"
                                onClick={handleApplyCoupon}
                                disabled={isApplyingCoupon || !couponCode}
                                className="min-h-[40px] bg-ink hover:bg-brand text-white px-4 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer"
                            >
                                {isApplyingCoupon ? '...' : 'Apply'}
                            </button>
                        </div>
                    ) : (
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <ShieldCheck size={16} className="text-emerald-700 shrink-0" />
                                <div>
                                    <p className="font-mono text-emerald-950 font-bold text-xs tracking-wide">
                                        {appliedCoupon.code}
                                    </p>
                                    <p className="text-emerald-700 text-[11px] font-medium">
                                        Coupon applied
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setAppliedCoupon(null);
                                    setCouponCode('');
                                    toast.success('Coupon removed');
                                }}
                                className="p-1.5 text-emerald-700 hover:text-red-600 rounded-md transition-colors cursor-pointer"
                                title="Remove Coupon"
                                aria-label="Remove Coupon"
                            >
                                <Trash2 size={15} />
                            </button>
                        </div>
                    )}
                </div>

                {/* Items List */}
                <div className="space-y-3 mb-6 max-h-60 overflow-y-auto pr-1">
                    {standaloneItems.map((item) => (
                        <div key={item.cart_item_id || item.id} className="flex gap-3 items-start">
                            <div className="w-11 h-11 bg-paper border border-hairline rounded-md flex-shrink-0 flex items-center justify-center p-1">
                                <img
                                    src={getImageUrl(item.image)}
                                    alt={item.title}
                                    className="max-w-full max-h-full object-contain mix-blend-multiply"
                                />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm text-ink font-medium truncate">{item.title}</p>
                                <p className="font-mono text-xs text-ink-muted">Qty: {item.quantity}</p>
                            </div>
                            <p className="font-mono text-sm font-semibold text-ink tabular-nums">
                                ₹{formatPrice(item.price * item.quantity)}
                            </p>
                        </div>
                    ))}

                    {Object.values(bundleGroups).map((group) => (
                        <div
                            key={`bundle-${group.id}`}
                            className="bg-paper rounded-lg border border-hairline p-3"
                        >
                            <div className="flex justify-between items-start mb-2 border-b border-hairline pb-2">
                                <div>
                                    <span className="font-mono text-[10px] font-bold text-brand uppercase tracking-wider block mb-0.5">
                                        Bundle Deal
                                    </span>
                                    <p className="text-sm text-ink font-semibold">{group.bundle_name}</p>
                                    <p className="font-mono text-xs text-ink-muted">Qty: {group.quantity}</p>
                                </div>
                                <div className="text-right font-mono tabular-nums">
                                    <span className="text-xs text-ink-muted line-through block">
                                        ₹{formatPrice(group.original_price * group.quantity)}
                                    </span>
                                    <span className="text-sm font-bold text-ink">
                                        ₹{formatPrice(group.bundle_price * group.quantity)}
                                    </span>
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-1">
                                {group.items.map((bi) => (
                                    <div
                                        key={bi.cart_item_id || bi.id}
                                        className="flex items-center gap-1.5 bg-stage border border-hairline rounded px-1.5 py-1"
                                    >
                                        <img
                                            src={getImageUrl(bi.image)}
                                            alt={bi.title}
                                            className="w-4 h-4 object-contain mix-blend-multiply"
                                        />
                                        <span className="text-[10px] text-ink-muted capitalize max-w-[80px] truncate">
                                            {bi.title}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Price Breakdown */}
                <div className="border-t border-hairline pt-4 space-y-2 mb-6 text-sm">
                    <div className="flex justify-between text-ink-muted">
                        <span>Items ({selectedItems.length})</span>
                        <span className="font-mono text-ink tabular-nums">₹{formatCurrency(subtotal)}</span>
                    </div>
                    {totalDiscount > 0 && (
                        <div className="flex justify-between text-emerald-700 font-medium">
                            <span>Discount</span>
                            <span className="font-mono tabular-nums">- ₹{formatCurrency(totalDiscount)}</span>
                        </div>
                    )}
                    <div className="flex justify-between text-ink-muted">
                        <span>CGST (9%)</span>
                        <span className="font-mono text-ink tabular-nums">₹{formatCurrency(cgst)}</span>
                    </div>
                    <div className="flex justify-between text-ink-muted">
                        <span>SGST (9%)</span>
                        <span className="font-mono text-ink tabular-nums">₹{formatCurrency(sgst)}</span>
                    </div>
                    <div className="flex justify-between text-ink-muted">
                        <span>Shipping ({activeShipping.label})</span>
                        <span className={`font-mono tabular-nums ${activeShipping.cost === 0 ? 'text-emerald-700 font-semibold' : 'text-ink'}`}>
                            {activeShipping.cost === 0 ? 'FREE' : `₹${formatPrice(activeShipping.cost)}`}
                        </span>
                    </div>
                    <div className="flex justify-between items-baseline text-ink font-bold text-base pt-3 border-t border-hairline mt-2">
                        <span>Order Total</span>
                        <span className="font-mono text-xl text-ink tabular-nums">₹{formatCurrency(totalAmount)}</span>
                    </div>
                </div>

                {!user && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900 mb-4">
                        <Lock size={14} className="text-amber-700 shrink-0 mt-0.5" />
                        <span>
                            <strong>Guest Checkout:</strong> Your delivery details are saved. Clicking below will prompt login to finalize payment.
                        </span>
                    </div>
                )}

                <button
                    type="button"
                    onClick={handlePayment}
                    disabled={loading}
                    className="w-full min-h-[48px] bg-brand hover:bg-brand-hover text-white font-semibold py-3 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm disabled:opacity-60 cursor-pointer"
                >
                    {loading ? (
                        <>
                            <Loader size={16} className="animate-spin" />
                            <span>Redirecting to Secure Payment...</span>
                        </>
                    ) : user ? (
                        <span>Proceed to Secure Payment</span>
                    ) : (
                        <>
                            <Lock size={15} />
                            <span>Log In to Place Order &amp; Pay</span>
                        </>
                    )}
                </button>

                <p className="text-xs text-center text-ink-muted mt-3">
                    By placing your order, you agree to Tronix365's privacy notice and terms of use.
                </p>
            </div>

            <div className="bg-stage border border-hairline rounded-xl p-4 flex items-center gap-3 text-xs text-ink-muted mt-4">
                <ShieldCheck className="text-emerald-700 shrink-0" size={18} />
                <span>256-bit encrypted PayU checkout · 100% genuine hardware</span>
            </div>

            {/* Mobile Sticky Bottom Bar */}
            <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-stage border-t border-hairline px-4 py-3 safe-area-bottom">
                <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
                    <div className="flex flex-col">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted font-semibold leading-none">
                            Total Payable
                        </span>
                        <div className="flex items-baseline gap-1.5 mt-1">
                            <span className="font-mono text-lg font-bold text-ink tabular-nums">₹{formatCurrency(totalAmount)}</span>
                            <span className="text-[10px] text-ink-muted">(incl. GST)</span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handlePayment}
                        disabled={loading}
                        className="flex-1 max-w-[220px] min-h-[44px] bg-brand hover:bg-brand-hover text-white font-semibold py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-1.5 text-sm cursor-pointer disabled:opacity-60"
                    >
                        {loading ? (
                            <>
                                <Loader size={15} className="animate-spin" />
                                <span>Processing...</span>
                            </>
                        ) : (
                            <>
                                <span>{user ? 'Pay Now' : 'Log In to Pay'}</span>
                                {user ? <ChevronRight size={16} /> : <Lock size={14} />}
                            </>
                        )}
                    </button>
                </div>
            </div>
        </>
    );
};

export default CheckoutOrderSummary;

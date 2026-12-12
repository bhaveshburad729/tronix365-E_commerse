import React, { useState, useEffect } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
    CheckCircle, 
    XCircle, 
    ArrowLeft, 
    RefreshCw, 
    ShoppingBag, 
    Package, 
    Calendar, 
    MapPin, 
    CreditCard,
    AlertCircle,
    AlertTriangle,
    Ban,
    Loader
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useCart } from '../context/CartContext';
import client from '../api/client';
import { getImageUrl } from '../utils/imageUtils';
import GoogleCustomerReviewsOptIn from '../components/GoogleCustomerReviewsOptIn';
import { formatOrderDateTime } from '../utils/orderUtils';
import { trackPurchase } from '../utils/analytics';

const PaymentStatus = () => {
    const [searchParams] = useSearchParams();
    const txnid = searchParams.get('txnid');
    const statusParam = (searchParams.get('status') || '').toLowerCase();
    const reasonParam = searchParams.get('reason') || '';
    const navigate = useNavigate();
    const { clearCart } = useCart();

    const [order, setOrder] = useState(null);
    const [loadingOrder, setLoadingOrder] = useState(true);
    const [retrying, setRetrying] = useState(false);

    // Determine status based on URL path & query parameters
    const isSuccess = window.location.pathname.includes('success');
    const isBounced = !isSuccess && (order?.status === 'payment_bounced' || statusParam.includes('bounce'));
    const isCancelled = !isSuccess && (order?.status === 'payment_cancelled' || statusParam.includes('cancel'));

    // Fetch order details by Transaction ID
    useEffect(() => {
        const fetchOrderDetails = async () => {
            if (!txnid) {
                setLoadingOrder(false);
                return;
            }
            try {
                const response = await client.get(`/orders/transaction/${txnid}`);
                setOrder(response.data);
            } catch (err) {
                console.error("Error fetching order:", err);
            } finally {
                setLoadingOrder(false);
            }
        };

        fetchOrderDetails();
    }, [txnid]);

    // Clear cart & track confirmed purchase conversion (deduplicated by txnid)
    useEffect(() => {
        if (isSuccess) {
            clearCart();
        }
    }, [isSuccess]);

    useEffect(() => {
        if (isSuccess && order) {
            trackPurchase(order);
        }
    }, [isSuccess, order]);

    // Handle Payment Retry
    const handleRetryPayment = async () => {
        if (!order) return;
        setRetrying(true);
        try {
            // 1. Request new PayU parameters and hash
            const response = await client.post(`/payment/retry/${order.id}`);
            const data = response.data;

            toast.success("Initiating secure payment retry...");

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
                phone: data.phone,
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
            console.error("Payment retry error:", error);
            toast.error(error.response?.data?.detail || "Payment retry failed. Please try again from Cart.");
            setRetrying(false);
        }
    };

    return (
        <div className="min-h-screen pt-20 sm:pt-24 pb-16 px-4 sm:px-6 bg-paper text-ink flex items-center justify-center">
            {isSuccess && order && <GoogleCustomerReviewsOptIn order={order} />}
            <div className="max-w-3xl w-full space-y-6">
                {/* Header Card */}
                <motion.div
                    initial={{ opacity: 0, y: -12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-stage border border-hairline rounded-xl p-6 sm:p-8 text-center"
                >
                    <div className="flex justify-center mb-5">
                        {isSuccess ? (
                            <CheckCircle className="text-emerald-600 w-16 h-16 sm:w-20 sm:h-20" />
                        ) : isBounced ? (
                            <AlertTriangle className="text-amber-600 w-16 h-16 sm:w-20 sm:h-20" />
                        ) : isCancelled ? (
                            <Ban className="text-rose-600 w-16 h-16 sm:w-20 sm:h-20" />
                        ) : (
                            <XCircle className="text-red-600 w-16 h-16 sm:w-20 sm:h-20" />
                        )}
                    </div>

                    <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink mb-2.5">
                        {isSuccess
                            ? 'Payment Successful'
                            : isBounced
                            ? 'Payment Bounced / Bank Declined'
                            : isCancelled
                            ? 'Payment Cancelled'
                            : 'Payment Failed'}
                    </h1>

                    <p className="text-ink-muted max-w-md mx-auto mb-6 text-sm sm:text-base leading-relaxed">
                        {isSuccess
                            ? 'Thank you! Your transaction completed successfully. Your order is placed and pending fulfillment.'
                            : isBounced
                            ? (reasonParam || order?.cancellation_reason || 'Your bank or card issuer declined the transaction. Your order is saved and you can retry below.')
                            : isCancelled
                            ? 'Checkout was cancelled before completion. Your cart and order details are safe, and you can retry anytime below.'
                            : "We couldn't process your payment. Your cart remains intact, and you can try again below."}
                    </p>

                    {txnid && (
                        <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-2 bg-paper border border-hairline px-3.5 py-1.5 rounded-md text-xs text-ink-muted">
                            <span className="font-semibold uppercase">Transaction ID:</span>
                            <span className="font-mono text-ink font-semibold break-all">{txnid}</span>
                        </div>
                    )}
                </motion.div>

                {/* Loading / Order Details Card */}
                {txnid && (
                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.08 }}
                        className="bg-stage border border-hairline rounded-xl overflow-hidden"
                    >
                        {loadingOrder ? (
                            <div className="p-10 text-center text-ink-muted flex flex-col items-center justify-center gap-3">
                                <Loader size={28} className="animate-spin text-brand" />
                                <p className="text-sm">Loading purchase details...</p>
                            </div>
                        ) : order ? (
                            <div>
                                {/* Summary Header */}
                                <div className="p-5 sm:p-6 border-b border-hairline bg-paper/60 flex flex-wrap justify-between items-center gap-4">
                                    <div className="flex items-center gap-3">
                                        <Package className="text-brand" size={20} />
                                        <div>
                                            <p className="font-mono text-[10px] text-ink-muted font-bold uppercase tracking-wider">Order Reference</p>
                                            <p className="font-mono text-ink font-bold text-sm">#order_tronix_{String(order.id).padStart(4, '0')}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <Calendar className="text-ink-muted" size={18} />
                                        <div>
                                            <p className="font-mono text-[10px] text-ink-muted font-bold uppercase tracking-wider">Order Placed At</p>
                                            <p className="text-ink font-medium text-sm">
                                                {formatOrderDateTime(order.created_at)}
                                            </p>
                                        </div>
                                    </div>
                                    <div>
                                        {order.status === 'payment_bounced' ? (
                                            <span className="font-mono px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1.5">
                                                <AlertTriangle size={12} /> Payment Bounced
                                            </span>
                                        ) : order.status === 'payment_cancelled' ? (
                                            <span className="font-mono px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider bg-rose-50 text-rose-800 border border-rose-200 inline-flex items-center gap-1.5">
                                                <Ban size={12} /> Payment Cancelled
                                            </span>
                                        ) : order.status === 'payment_failed' ? (
                                            <span className="font-mono px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider bg-red-50 text-red-700 border border-red-200 inline-flex items-center gap-1.5">
                                                <XCircle size={12} /> Payment Failed
                                            </span>
                                        ) : order.status === 'payment_received' || order.status === 'confirmed' ? (
                                            <span className="font-mono px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1.5">
                                                <CheckCircle size={12} /> Payment Confirmed
                                            </span>
                                        ) : (
                                            <span className="font-mono px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1.5">
                                                Awaiting Payment
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Items list */}
                                <div className="p-5 sm:p-6 border-b border-hairline space-y-3.5">
                                    <h3 className="font-mono text-[11px] font-bold text-ink-muted uppercase tracking-wider">Items Purchased</h3>
                                    {order.items && order.items.map((item) => (
                                        <div key={item.id} className="flex gap-3 sm:gap-4 items-center justify-between">
                                            <div className="flex gap-3 items-center min-w-0 flex-1">
                                                <div className="w-11 h-11 bg-paper rounded-lg flex-shrink-0 flex items-center justify-center p-1 border border-hairline">
                                                    <img src={getImageUrl(item.product?.image)} className="max-w-full max-h-full object-contain mix-blend-multiply" alt="Product" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-sm font-medium text-ink truncate">{item.product?.title || 'Product Item'}</p>
                                                    <p className="font-mono text-xs text-ink-muted">Qty: {item.quantity}</p>
                                                </div>
                                            </div>
                                            <p className="font-mono text-sm font-semibold text-ink shrink-0 tabular-nums">₹{item.price_at_purchase * item.quantity}</p>
                                        </div>
                                    ))}
                                </div>

                                {/* Address & Bill Details */}
                                <div className="grid grid-cols-1 md:grid-cols-2">
                                    {/* Shipping Address */}
                                    <div className="p-5 sm:p-6 border-b md:border-b-0 md:border-r border-hairline space-y-1.5">
                                        <h4 className="font-mono text-[11px] font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5 mb-3">
                                            <MapPin size={13} className="text-brand" /> {order.shipping_method === 'pickup' ? 'Store Pickup Location' : 'Shipping Address'}
                                        </h4>
                                        {order.shipping_method === 'pickup' ? (
                                            <>
                                                <p className="text-sm font-semibold text-ink">Tronix365 Pune Office Desk</p>
                                                <p className="text-xs sm:text-sm text-ink-muted">Pickup Counter · Hours: 9:30 AM – 6:00 PM</p>
                                                <p className="text-xs sm:text-sm text-ink-muted">Customer: {order.full_name} ({order.phone})</p>
                                            </>
                                        ) : (
                                            <>
                                                <p className="text-sm font-semibold text-ink">{order.full_name}</p>
                                                <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">{order.address_line}</p>
                                                <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">{order.city}, {order.state} - {order.pincode}</p>
                                                <p className="font-mono text-xs text-ink-muted">Mobile: {order.phone}</p>
                                            </>
                                        )}
                                    </div>

                                    {/* Bill Breakdown */}
                                    <div className="p-5 sm:p-6 space-y-2.5 bg-paper/40 text-xs">
                                        <h4 className="font-mono text-[11px] font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5 mb-3">
                                            <CreditCard size={13} className="text-brand" /> Payment Summary
                                        </h4>
                                        <div className="flex justify-between text-ink-muted">
                                            <span>Subtotal (excl. GST)</span>
                                            <span className="font-mono text-ink tabular-nums">₹{(order.subtotal_before_gst ?? (order.total_amount - (order.gst_amount || 0))).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                                        </div>
                                        <div className="flex justify-between text-ink-muted">
                                            <span>CGST (9%)</span>
                                            <span className="font-mono text-ink tabular-nums">+ ₹{((order.gst_amount || 0) / 2).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                                        </div>
                                        <div className="flex justify-between text-ink-muted">
                                            <span>SGST (9%)</span>
                                            <span className="font-mono text-ink tabular-nums">+ ₹{((order.gst_amount || 0) / 2).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                                        </div>
                                        <div className="flex justify-between text-ink-muted">
                                            <span>Shipping ({order.shipping_method === 'pickup' ? 'Store Pickup' : order.shipping_method ? order.shipping_method.charAt(0).toUpperCase() + order.shipping_method.slice(1) : 'Standard'})</span>
                                            <span className={`font-mono tabular-nums ${order.shipping_cost > 0 ? 'text-ink' : 'text-emerald-700 font-semibold'}`}>
                                                {order.shipping_cost > 0 ? `₹${Number(order.shipping_cost).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'FREE'}
                                            </span>
                                        </div>
                                        {order.coupon_code && (
                                            <div className="flex justify-between text-emerald-700 font-medium">
                                                <span>Coupon Discount ({order.coupon_code})</span>
                                                <span className="font-mono tabular-nums">- ₹{Number(order.discount_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between text-sm font-bold text-ink pt-2.5 border-t border-hairline">
                                            <span>Paid Amount</span>
                                            <span className="font-mono text-ink tabular-nums">₹{Number(order.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="p-6 text-center text-red-600 flex items-center gap-2 justify-center text-sm">
                                <AlertCircle size={18} />
                                <p>Failed to retrieve summary for this order record.</p>
                            </div>
                        )}
                    </motion.div>
                )}

                {/* Actions Row */}
                <div className="flex flex-col sm:flex-row gap-3">
                    {isSuccess ? (
                        <>
                            <button
                                type="button"
                                onClick={() => navigate('/dashboard')}
                                className="flex-1 min-h-[44px] bg-brand hover:bg-brand-hover text-white font-semibold py-3 px-5 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm cursor-pointer"
                            >
                                <ShoppingBag size={17} />
                                <span>Track Order Details</span>
                            </button>
                            <Link
                                to="/shop"
                                className="flex-1 min-h-[44px] bg-stage hover:border-ink/40 text-ink font-medium py-3 px-5 rounded-lg border border-hairline transition-colors text-center flex items-center justify-center gap-2 text-sm"
                            >
                                <ArrowLeft size={17} />
                                <span>Continue Shopping</span>
                            </Link>
                        </>
                    ) : (
                        <>
                            {order && (
                                <button
                                    type="button"
                                    onClick={handleRetryPayment}
                                    disabled={retrying}
                                    className="flex-grow min-h-[44px] bg-brand hover:bg-brand-hover text-white font-semibold py-3 px-5 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {retrying ? (
                                        <>
                                            <Loader size={17} className="animate-spin" />
                                            <span>Redirecting to Gateway...</span>
                                        </>
                                    ) : (
                                        <>
                                            <RefreshCw size={17} />
                                            <span>Retry Secure Payment</span>
                                        </>
                                    )}
                                </button>
                            )}
                            <Link
                                to="/cart"
                                className="flex-1 min-h-[44px] bg-stage hover:border-ink/40 text-ink font-medium py-3 px-5 rounded-lg border border-hairline transition-colors text-center flex items-center justify-center gap-2 text-sm"
                            >
                                <ShoppingBag size={17} />
                                <span>Back to Shopping Cart</span>
                            </Link>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default PaymentStatus;

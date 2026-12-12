import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Package, ChevronLeft, CheckCircle, Clock, XCircle, FileText, Truck, CreditCard, User, Check, Calendar, AlertTriangle, Ban, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import client from '../api/client';
import { getImageUrl } from '../utils/imageUtils';
import TaxInvoiceModal from '../components/invoice/TaxInvoiceModal';
import { slugify } from '../utils/slugify';
import { formatOrderDateTime } from '../utils/orderUtils';
import { formatPrice } from '../utils/priceUtils';

const OrderDetails = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [showInvoiceModal, setShowInvoiceModal] = useState(false);

    useEffect(() => {
        const fetchOrder = async () => {
            try {
                const res = await client.get(`/orders/${id}`);
                setOrder(res.data);
            } catch (error) {
                console.error("Order details error:", error);
                toast.error("Failed to load order details");
                navigate('/dashboard');
            } finally {
                setLoading(false);
            }
        };

        fetchOrder();
    }, [id, navigate]);

    if (loading) {
        return <div className="min-h-screen pt-24 text-center text-ink-muted bg-paper">Loading order details...</div>;
    }

    if (!order) {
        return <div className="min-h-screen pt-24 text-center text-ink-muted bg-paper">Order not found.</div>;
    }

    const formattedStatus = 
        order.status === 'payment_bounced' ? 'Payment Bounced' :
        order.status === 'payment_cancelled' ? 'Payment Cancelled' :
        order.status === 'payment_failed' ? 'Payment Failed' :
        order.status === 'payment_received' ? 'Payment Received' :
        order.status === 'confirmed' ? 'Order Confirmed' :
        order.status === 'pending' ? 'Awaiting Payment' :
        order.status ? order.status.replace(/_/g, ' ').toUpperCase() : 'PENDING';

    const statusBadgeStyle = 
        order.status === 'payment_bounced' || order.status === 'pending' ? 'bg-amber-50 text-amber-800 border-amber-200' :
        order.status === 'payment_cancelled' ? 'bg-rose-50 text-rose-800 border-rose-200' :
        order.status === 'payment_failed' ? 'bg-red-50 text-red-700 border-red-200' :
        order.status === 'payment_received' || order.status === 'confirmed' || order.status === 'delivered' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' :
        'bg-paper text-ink border-hairline';

    return (
        <div className="min-h-screen pt-20 sm:pt-24 pb-16 px-4 sm:px-6 lg:px-8 bg-paper text-ink">
            <div className="max-w-5xl mx-auto">
                {/* Back Navigation */}
                <button
                    type="button"
                    onClick={() => navigate('/dashboard')}
                    className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink mb-6 transition-colors cursor-pointer"
                >
                    <ChevronLeft size={18} /> Back to Dashboard
                </button>

                <div className="bg-stage border border-hairline rounded-xl overflow-hidden mb-6">
                    {/* Header */}
                    <div className="p-5 sm:p-6 border-b border-hairline bg-paper/60 flex flex-wrap items-center justify-between gap-4">
                        <div>
                            <h1 className="font-display text-xl sm:text-2xl font-bold text-ink mb-1">Order Details</h1>
                            <p className="font-mono text-xs text-ink-muted">
                                {formatOrderDateTime(order.created_at)} · #order_tronix_{String(order.id).padStart(4, '0')}
                            </p>
                        </div>
                        <span className={`font-mono px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider border ${statusBadgeStyle}`}>
                            {formattedStatus}
                        </span>
                    </div>

                    <div className="p-5 sm:p-8">
                        {/* Status Pipeline Stepper or Diagnostic Banner */}
                        <div className="bg-paper border border-hairline rounded-xl p-5 sm:p-6 mb-8">
                            {order.status === 'payment_bounced' ? (
                                <div className="flex flex-col items-center justify-center py-4 text-center">
                                    <div className="w-16 h-16 rounded-full bg-amber-500/20 flex items-center justify-center border border-amber-500/30 mb-3">
                                        <AlertTriangle size={32} className="text-amber-400" />
                                    </div>
                                    <h3 className="text-amber-300 font-bold text-lg">Payment Bounced / Bank Declined</h3>
                                    <p className="text-gray-300 text-sm mt-1 max-w-lg font-medium">
                                        {order.cancellation_reason || 'Your payment was declined by your bank or card issuer (card authentication bounce, limit exceeded, or insufficient balance). Your order is saved, and you can retry payment anytime.'}
                                    </p>
                                </div>
                            ) : order.status === 'payment_cancelled' ? (
                                <div className="flex flex-col items-center justify-center py-4 text-center">
                                    <div className="w-16 h-16 rounded-full bg-rose-500/20 flex items-center justify-center border border-rose-500/30 mb-3">
                                        <Ban size={32} className="text-rose-400" />
                                    </div>
                                    <h3 className="text-rose-400 font-bold text-lg">Payment Cancelled</h3>
                                    <p className="text-gray-300 text-sm mt-1 max-w-lg font-medium">
                                        The checkout transaction was cancelled before payment could complete. You can resume checkout or place a new order anytime.
                                    </p>
                                </div>
                            ) : order.status === 'payment_failed' ? (
                                <div className="flex flex-col items-center justify-center py-4 text-center">
                                    <div className="w-16 h-16 rounded-full bg-red-500/20 flex items-center justify-center border border-red-500/30 mb-3">
                                        <XCircle size={32} className="text-red-500" />
                                    </div>
                                    <h3 className="text-red-400 font-bold text-lg">Payment Failed</h3>
                                    <p className="text-gray-300 text-sm mt-1 max-w-lg font-medium">
                                        {order.cancellation_reason || 'We were unable to complete this payment transaction. Please verify your payment details and retry.'}
                                    </p>
                                </div>
                            ) : order.status === 'cancelled' || order.status === 'deleted' ? (
                                <div className="flex flex-col items-center justify-center py-4 text-center">
                                    <div className="w-16 h-16 rounded-full bg-red-500/20 flex items-center justify-center border border-red-500/30 mb-3">
                                        <XCircle size={32} className="text-red-500" />
                                    </div>
                                    <h3 className="text-red-400 font-bold text-lg">Order Cancelled</h3>
                                    <p className="text-gray-300 text-sm mt-1 text-center font-medium">
                                        Reason: {order.cancellation_reason || 'Cancelled by store administrator'}<br/>
                                        Refund Status: <span className="text-emerald-400 font-bold">{order.refund_status || 'Full Refund Initiated (3-7 Working Days)'}</span>
                                    </p>
                                </div>
                            ) : (
                                <div className="flex items-center justify-between relative z-10">
                                    {['pending', 'confirmed', 'shipped', 'delivered'].map((step, idx, arr) => {
                                        const pipelineStatus = order.status === 'payment_received' ? 'confirmed' : order.status;
                                        const stepIndex = arr.indexOf(pipelineStatus);
                                        const isActive = pipelineStatus === step || (stepIndex !== -1 && stepIndex >= idx);
                                        const isCurrent = pipelineStatus === step;
                                        return (
                                            <div key={step} className="flex flex-col items-center flex-1 relative px-0.5">
                                                {/* Connecting Line */}
                                                {idx !== arr.length - 1 && (
                                                    <div className={`absolute top-4 sm:top-5 left-[50%] right-[-50%] h-[2px] ${isActive && stepIndex > idx ? 'bg-brand' : 'bg-hairline'}`} />
                                                )}

                                                {/* Step Circle */}
                                                <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center relative z-10 transition-colors ${isActive ? 'bg-brand text-white' : 'bg-stage text-ink-muted border border-hairline'
                                                    }`}>
                                                    {isActive && !isCurrent ? <Check className="w-4 h-4 sm:w-5 sm:h-5" /> :
                                                        step === 'pending' ? <Clock className="w-4 h-4 sm:w-5 sm:h-5" /> :
                                                            step === 'confirmed' ? <Package className="w-4 h-4 sm:w-5 sm:h-5" /> :
                                                                step === 'shipped' ? <Truck className="w-4 h-4 sm:w-5 sm:h-5" /> : <Check className="w-4 h-4 sm:w-5 sm:h-5" />}
                                                </div>

                                                {/* Step Label */}
                                                <p className={`mt-2 font-mono text-[10px] sm:text-xs font-bold uppercase text-center leading-tight ${isActive ? 'text-ink' : 'text-ink-muted'}`}>
                                                    {step === 'pending' ? 'Pending' : step === 'confirmed' ? 'Confirmed' : step.replace('_', ' ')}
                                                </p>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Store Pickup Desk Info (without artificial 2-3 hour timing) */}
                        {order.shipping_method === 'pickup' && (
                            <div className="bg-violet-500/10 border border-violet-500/20 rounded-2xl p-5 mb-8">
                                <h3 className="text-sm font-bold text-violet-300 uppercase tracking-wider mb-2 flex items-center gap-2">
                                    🏬 Store / Office Pickup
                                </h3>
                                <p className="text-sm text-gray-300">
                                    <strong>Pickup Desk:</strong> Tronix365 Pune Office &nbsp;|&nbsp; <strong>Operating Hours:</strong> 9:30 AM – 6:00 PM
                                </p>
                            </div>
                        )}

                        {/* Active Shipping Details Box (Synchronized with Admin Input) */}
                        {(order.courier || order.tracking_number || order.estimated_delivery_date || order.estimated_arrival_time) && (
                            <div className="bg-blue-500/10 border border-blue-500/20 rounded-2xl p-5 mb-8">
                                <h3 className="text-sm font-bold text-blue-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                                    <Truck size={18} className="text-blue-400" /> Courier & Shipment Tracking
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                                    <div>
                                        <p className="text-xs text-gray-400 font-medium">Shipping Courier / Partner</p>
                                        <p className="text-white font-bold text-base mt-0.5">{order.courier || 'Standard Courier Delivery'}</p>
                                    </div>
                                    {order.tracking_number && (
                                        <div>
                                            <p className="text-xs text-gray-400 font-medium">Tracking Number</p>
                                            <p className="text-blue-400 font-mono font-bold text-base mt-0.5">{order.tracking_number}</p>
                                        </div>
                                    )}
                                    {(order.estimated_delivery_date || order.estimated_arrival_time) && (
                                        <div>
                                            <p className="text-xs text-gray-400 font-medium">Estimated Delivery / Arrival</p>
                                            <p className="text-emerald-400 font-bold text-base mt-0.5">{order.estimated_delivery_date || order.estimated_arrival_time}</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Registered B2B GST Details Box */}
                        {(order.is_gst_invoice || order.gstin || order.company_name) && (
                            <div className="bg-violet-500/10 border border-violet-500/30 rounded-2xl p-5 mb-8">
                                <h3 className="text-sm font-bold text-violet-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                                    🏢 B2B Company GST Billing Information
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                                    <div>
                                        <p className="text-xs text-gray-400 font-medium">Company Name</p>
                                        <p className="text-white font-bold text-base mt-0.5">{order.company_name || 'N/A'}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-gray-400 font-medium">Customer GSTIN</p>
                                        <p className="text-violet-400 font-mono font-bold text-base mt-0.5 tracking-wider">{order.gstin || 'N/A'}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-gray-400 font-medium">Registered Business Address</p>
                                        <p className="text-gray-300 text-xs mt-0.5">{order.company_address || order.address_line || 'N/A'}</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Status Grid Dossier */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
                            <div className="bg-paper border border-hairline p-5 rounded-xl">
                                <h3 className="font-mono text-ink-muted text-[11px] uppercase tracking-wider font-bold mb-4 flex items-center gap-2">
                                    <User size={14} className="text-brand" /> Customer Information
                                </h3>
                                <div className="space-y-3">
                                    <div>
                                        <p className="font-mono text-[10px] text-ink-muted uppercase tracking-wider font-bold mb-0.5">Full Name</p>
                                        <div className="text-sm text-ink font-medium">{order.full_name || 'N/A'}</div>
                                    </div>
                                    <div>
                                        <p className="font-mono text-[10px] text-ink-muted uppercase tracking-wider font-bold mb-0.5">Email</p>
                                        <div className="text-sm text-ink-muted break-all">{order.customer_email || 'N/A'}</div>
                                    </div>
                                    <div>
                                        <p className="font-mono text-[10px] text-ink-muted uppercase tracking-wider font-bold mb-0.5">Phone Number</p>
                                        <div className="font-mono text-sm text-ink-muted">{order.phone || 'N/A'}</div>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-paper border border-hairline p-5 rounded-xl">
                                <h3 className="font-mono text-ink-muted text-[11px] uppercase tracking-wider font-bold mb-4 flex items-center gap-2">
                                    <CreditCard size={14} className="text-emerald-700" /> Payment &amp; Timeline
                                </h3>
                                <div className="space-y-3">
                                    <div>
                                        <p className="font-mono text-[10px] text-ink-muted uppercase tracking-wider font-bold mb-0.5">Transaction ID</p>
                                        <div className="text-xs text-ink font-mono bg-stage border border-hairline px-2 py-1 rounded inline-block break-all">{order.txnid || 'Online / Verified'}</div>
                                    </div>
                                    <div>
                                        <p className="font-mono text-[10px] text-ink-muted uppercase tracking-wider font-bold mb-0.5">Order Placed At</p>
                                        <div className="text-xs text-ink-muted flex items-center gap-1.5">
                                            <Calendar size={12} />
                                            {new Date(order.created_at).toLocaleString('en-IN', { hour: 'numeric', minute: 'numeric', hour12: true, day: 'numeric', month: 'short', year: 'numeric' })}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-paper border border-hairline p-5 rounded-xl">
                                <h3 className="font-mono text-ink-muted text-[11px] uppercase tracking-wider font-bold mb-4 flex items-center gap-2">
                                    <FileText size={14} className="text-brand" /> Financial Summary
                                </h3>
                                <div className="space-y-2 text-xs">
                                    <div className="flex justify-between text-ink-muted">
                                        <span>Subtotal (excl. GST)</span>
                                        <span className="font-mono text-ink tabular-nums">₹{(order.subtotal_before_gst ?? (order.total_amount - (order.shipping_cost || 0) - (order.gst_amount || 0))).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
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
                                        <span>
                                            Shipping ({
                                                order.shipping_method === 'express' ? 'Express Air' :
                                                order.shipping_method === 'surface' ? 'Surface' :
                                                order.shipping_method === 'pickup' ? 'Store Pickup' :
                                                order.shipping_method ? order.shipping_method.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') :
                                                'Standard'
                                            })
                                        </span>
                                        <span className={`font-mono tabular-nums ${order.shipping_cost > 0 ? 'text-ink font-semibold' : 'text-emerald-700 font-semibold'}`}>
                                            {order.shipping_cost > 0 ? `+ ₹${formatPrice(order.shipping_cost)}` : 'FREE'}
                                        </span>
                                    </div>

                                    {order.discount_amount > 0 && (
                                        <div className="flex justify-between text-emerald-700 font-semibold border-t border-hairline pt-2">
                                            <span>
                                                Discount {order.coupon_code ? `(${order.coupon_code})` : ''}
                                            </span>
                                            <span className="font-mono tabular-nums">- ₹{Number(order.discount_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between text-sm font-bold text-ink pt-2 border-t border-hairline mt-2">
                                        <span>Grand Total</span>
                                        <span className="font-mono text-ink tabular-nums">₹{Number(order.total_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Order Items */}
                        <h3 className="font-display text-base font-semibold text-ink mb-4">Items in this order</h3>
                        <div className="space-y-3">
                            {order.items && order.items.map((item, index) => (
                                <div key={index} className="flex flex-col sm:flex-row gap-4 sm:gap-6 p-4 bg-paper border border-hairline rounded-xl">
                                    {/* Product Image */}
                                    <div
                                        className="w-20 h-20 bg-stage rounded-lg border border-hairline p-2 flex-shrink-0 flex items-center justify-center cursor-pointer hover:border-ink/40 transition-colors"
                                        onClick={() => navigate(item.product?.title ? `/product/${slugify(item.product.title)}` : `/product/${item.product_id}`)}
                                    >
                                        {item.product ? (
                                            <img src={getImageUrl(item.product.image)} className="max-w-full max-h-full object-contain mix-blend-multiply" alt={item.product.title} />
                                        ) : (
                                            <Package size={28} className="text-ink-muted" />
                                        )}
                                    </div>

                                    {/* Product Details */}
                                    <div className="flex-1 space-y-1">
                                        <h4
                                            className="font-display text-base font-semibold text-ink hover:text-brand cursor-pointer line-clamp-2"
                                            onClick={() => navigate(item.product?.title ? `/product/${slugify(item.product.title)}` : `/product/${item.product_id}`)}
                                        >
                                            {item.product ? item.product.title : `Product ID: ${item.product_id}`}
                                            {item.bundle_id && (
                                                <span className="ml-2 font-mono bg-brand/10 text-brand text-[10px] uppercase font-bold px-1.5 py-0.5 rounded border border-brand/20">
                                                    Bundle
                                                </span>
                                            )}
                                        </h4>
                                        <p className="text-xs text-ink-muted">Sold by Tronix365</p>
                                        <div className="font-mono text-sm text-ink font-bold mt-1.5 tabular-nums">
                                            ₹{formatPrice(item.price_at_purchase || (item.product && (item.product.price || item.product.sale_price)) || 0)}
                                        </div>
                                    </div>

                                    {/* Actions & Qty */}
                                    <div className="sm:text-right space-y-2 flex-shrink-0">
                                        <p className="font-mono text-xs text-ink-muted">Qty: <span className="text-ink font-bold">{item.quantity}</span></p>
                                        <button
                                            type="button"
                                            onClick={() => navigate(item.product?.title ? `/product/${slugify(item.product.title)}` : `/product/${item.product_id}`)}
                                            className="w-full sm:w-auto mt-1 bg-ink hover:bg-brand text-white px-4 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                                        >
                                            Buy it again
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* TaxInvoiceModal temporarily hidden
            <TaxInvoiceModal
                isOpen={showInvoiceModal}
                onClose={() => setShowInvoiceModal(false)}
                order={order}
            />
            */}
        </div>
    );
};

export default OrderDetails;

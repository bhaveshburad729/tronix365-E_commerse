import React, { useState } from 'react';
import { Package, Calendar, Eye, FileText, Clock, Zap, Store } from 'lucide-react';
import TaxInvoiceModal from '../invoice/TaxInvoiceModal';
import { formatOrderDateTime, isPickupOrFreeShipping } from '../../utils/orderUtils';

const OrdersSection = ({
    orders,
    orderStatusFilter,
    setOrderStatusFilter,
    navigate,
    hasMore,
    loadingMore,
    handleLoadMore,
}) => {
    const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState(null);

    const filteredOrders = orders.filter(
        (o) => orderStatusFilter === 'All' || o.status === orderStatusFilter
    );

    return (
        <div className="space-y-6">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-ink">Order History</h2>

            {/* Order Status Tabs - Scrollable on mobile */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none sm:flex-wrap">
                {['All', 'pending', 'confirmed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'].map((status) => (
                    <button
                        type="button"
                        key={status}
                        onClick={() => setOrderStatusFilter(status)}
                        className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors border whitespace-nowrap cursor-pointer ${
                            orderStatusFilter === status
                                ? 'bg-ink text-white border-ink'
                                : 'bg-stage hover:border-ink/30 text-ink-muted border-hairline hover:text-ink'
                        }`}
                    >
                        {status === 'All' ? 'All Orders' : status.replace(/_/g, ' ').toUpperCase()}
                    </button>
                ))}
            </div>

            {orders.length === 0 ? (
                <div className="bg-stage border border-hairline rounded-xl p-10 text-center">
                    <Package size={36} className="mx-auto text-ink-muted mb-3" />
                    <h3 className="font-display text-lg font-semibold text-ink mb-1.5">No orders yet</h3>
                    <button
                        type="button"
                        onClick={() => navigate('/shop')}
                        className="text-sm font-medium text-brand hover:underline cursor-pointer"
                    >
                        Start shopping
                    </button>
                </div>
            ) : (
                <div className="space-y-3">
                    {filteredOrders.map((order) => (
                        <div
                            key={order.id}
                            onClick={() => navigate(`/order/${order.id}`)}
                            className="bg-stage border border-hairline hover:border-ink/30 rounded-xl p-5 transition-colors group flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer"
                            title="Click to view order details"
                        >
                            {/* Left section: ID & Date */}
                            <div className="flex items-center gap-4">
                                <div className="w-11 h-11 rounded-lg bg-paper border border-hairline flex items-center justify-center text-ink shrink-0">
                                    <Package size={20} />
                                </div>
                                <div>
                                    <h3 className="font-mono text-ink font-bold text-sm sm:text-base leading-tight flex flex-wrap items-center gap-2">
                                        <span>#order_tronix_{String(order.id).padStart(4, '0')}</span>
                                        <span className="font-sans text-xs font-normal text-ink-muted flex items-center gap-1 bg-paper px-2 py-0.5 rounded border border-hairline">
                                            <Clock size={11} className="text-ink-muted" />
                                            {formatOrderDateTime(order.created_at)}
                                        </span>
                                    </h3>
                                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                        {isPickupOrFreeShipping(order).isPickup && (
                                            <span className="text-[11px] font-medium text-brand bg-brand/5 px-2 py-0.5 rounded border border-brand/20 flex items-center gap-1">
                                                <Store size={11} />
                                                Store Pickup (Pune Office)
                                            </span>
                                        )}
                                        {isPickupOrFreeShipping(order).isFreeShipping && (
                                            <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1">
                                                <Zap size={11} />
                                                Free Shipping (Ready in 2–3 hrs)
                                            </span>
                                        )}
                                        {order.courier && (
                                            <p className="font-mono text-xs text-ink-muted">
                                                <strong className="text-ink">{order.courier}</strong>{' '}
                                                {order.tracking_number ? `(${order.tracking_number})` : ''}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Middle section: Stats */}
                            <div className="flex flex-wrap items-center gap-x-8 gap-y-3 sm:ml-auto mr-2">
                                <div>
                                    <p className="font-mono text-[10px] text-ink-muted uppercase tracking-wider font-bold mb-0.5">
                                        Total
                                    </p>
                                    <p className="font-mono text-ink font-bold text-sm sm:text-base tabular-nums">
                                        ₹{order.total_amount.toLocaleString()}
                                    </p>
                                    {order.coupon_code && (
                                        <p className="font-mono text-[10px] text-emerald-700 font-medium mt-0.5">
                                            {order.coupon_code} (-₹{order.discount_amount})
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <p className="font-mono text-[10px] text-ink-muted uppercase tracking-wider font-bold mb-0.5">
                                        Items
                                    </p>
                                    <p className="font-mono text-ink font-medium text-sm sm:text-base tabular-nums">
                                        {Array.isArray(order.items) ? order.items.length : 0}
                                    </p>
                                </div>
                                <div>
                                    <p className="font-mono text-[10px] text-ink-muted uppercase tracking-wider font-bold mb-1">
                                        Status
                                    </p>
                                    <span
                                        className={`font-mono px-2.5 py-1 rounded text-[10px] uppercase tracking-wider font-bold border ${
                                            order.status === 'confirmed' || order.status === 'payment_received' || order.status === 'delivered'
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                : order.status === 'payment_bounced' || order.status === 'pending'
                                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                : order.status === 'shipped' || order.status === 'out_for_delivery'
                                                ? 'bg-blue-50 text-blue-800 border-blue-200'
                                                : 'bg-red-50 text-red-700 border-red-200'
                                        }`}
                                    >
                                        {order.status === 'confirmed'
                                            ? 'Order Confirmed'
                                            : order.status === 'payment_received'
                                            ? 'Payment Received'
                                            : order.status === 'payment_bounced'
                                            ? 'Payment Bounced'
                                            : order.status === 'payment_cancelled'
                                            ? 'Payment Cancelled'
                                            : order.status === 'payment_failed'
                                            ? 'Payment Failed'
                                            : order.status === 'pending'
                                            ? 'Awaiting Payment'
                                            : order.status === 'deleted' || order.status === 'cancelled'
                                            ? 'Cancelled'
                                            : order.status.replace(/_/g, ' ')}
                                    </span>
                                </div>
                            </div>

                            {/* Right Action Button */}
                            <div className="flex items-center gap-2 w-full sm:w-auto">
                                <button
                                    type="button"
                                    onClick={() => navigate(`/order/${order.id}`)}
                                    className="w-full sm:w-auto px-4 py-2 bg-paper hover:bg-ink hover:text-white border border-hairline rounded-lg text-ink text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                                >
                                    <Eye size={15} />
                                    <span>View Details</span>
                                </button>
                            </div>
                        </div>
                    ))}

                    {filteredOrders.length === 0 && (
                        <div className="text-center py-12 px-4 bg-stage border border-hairline rounded-xl">
                            <Package size={24} className="text-ink-muted mx-auto mb-3" />
                            <h3 className="font-display text-base font-semibold text-ink mb-1">No Orders Found</h3>
                            <p className="text-ink-muted text-sm">
                                You have no orders matching the &lsquo;{orderStatusFilter}&rsquo; status.
                            </p>
                        </div>
                    )}
                </div>
            )}

            {hasMore && (
                <div className="flex justify-center pt-4">
                    <button
                        type="button"
                        onClick={handleLoadMore}
                        disabled={loadingMore}
                        className="px-6 py-2.5 bg-stage border border-hairline hover:border-ink/40 rounded-lg text-ink text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
                    >
                        {loadingMore ? 'Loading...' : 'Load Older Orders'}
                    </button>
                </div>
            )}
        </div>
    );
};

export default OrdersSection;

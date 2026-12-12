import React from 'react';

const ShippingMethodSelector = ({
    shippingOptions,
    selectedShipping,
    setSelectedShipping,
}) => {
    return (
        <div className="bg-stage border border-hairline rounded-xl p-5 sm:p-6">
            <div className="flex items-center gap-3 mb-5 border-b border-hairline pb-4">
                <span className="font-mono bg-ink text-white w-7 h-7 rounded-md flex items-center justify-center font-bold text-xs">
                    2
                </span>
                <h2 className="font-display text-lg font-semibold text-ink">Shipping Method</h2>
            </div>
            <div className="space-y-3">
                {shippingOptions.map((opt) => {
                    const Icon = opt.icon;
                    const isActive = selectedShipping === opt.id;
                    return (
                        <div key={opt.id} className="space-y-2">
                            <label
                                className={`flex items-center gap-4 p-4 border rounded-lg cursor-pointer transition-colors ${
                                    isActive
                                        ? 'border-brand bg-brand/5'
                                        : 'border-hairline hover:border-ink/30 bg-paper/40'
                                }`}
                            >
                                <input
                                    type="radio"
                                    name="checkout_shipping"
                                    value={opt.id}
                                    checked={isActive}
                                    onChange={() => {
                                        setSelectedShipping(opt.id);
                                        try {
                                            sessionStorage.setItem('tronix_shipping', opt.id);
                                        } catch {}
                                    }}
                                    className="w-4 h-4 accent-brand"
                                />
                                <Icon
                                    size={18}
                                    className={isActive ? 'text-brand' : 'text-ink-muted'}
                                />
                                <div className="flex-1">
                                    <p className="font-medium text-sm text-ink">
                                        {opt.label}
                                    </p>
                                    <p className="text-xs text-ink-muted">{opt.desc}</p>
                                </div>
                                <span
                                    className={`font-mono font-bold text-sm shrink-0 ${
                                        opt.cost === 0 ? 'text-emerald-700' : 'text-ink'
                                    }`}
                                >
                                    {opt.cost === 0 ? 'FREE' : `₹${opt.cost}`}
                                </span>
                            </label>

                            {isActive && opt.id === 'pickup' && (
                                <div className="text-xs p-3 rounded-lg border bg-paper text-ink border-hairline">
                                    <p className="font-semibold text-ink mb-0.5">
                                        Pickup Location: Tronix365 Pune Office
                                    </p>
                                    <p className="text-ink-muted leading-relaxed">
                                        Collect directly from our Pune office desk during business hours (9:30 AM – 6:00 PM).
                                    </p>
                                </div>
                            )}

                            {isActive && opt.cost === 0 && opt.id !== 'pickup' && (
                                <div className="text-xs p-3 rounded-lg border bg-emerald-50 text-emerald-900 border-emerald-200">
                                    <p className="font-semibold text-emerald-950 mb-0.5">
                                        Ready in 2–3 Hours Guaranteed
                                    </p>
                                    <p className="text-emerald-800 leading-relaxed">
                                        Your free shipping order will be packed and dispatched from our facility within 2–3 hours from order placement time.
                                    </p>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default ShippingMethodSelector;

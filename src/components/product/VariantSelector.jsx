import React from 'react';
import { Check, Layers } from 'lucide-react';

const VariantSelector = ({ product, activeVariantId, onSelectVariant }) => {
    if (!product?.variants || product.variants.length <= 1) {
        return null;
    }

    const variants = product.variants;
    const variantType = variants[0]?.variant_type || 'Variant Option';

    return (
        <div className="my-5 p-4 rounded-xl bg-stage border border-hairline">
            <div className="flex items-center gap-2 mb-3">
                <Layers size={15} className="text-brand" />
                <span className="font-mono text-[11px] uppercase font-bold tracking-wider text-ink-muted">
                    Select {variantType}
                </span>
            </div>

            <div className="flex flex-wrap gap-2">
                {variants.map((v) => {
                    const isSelected = v.id === activeVariantId;
                    const isOutOfStock = v.stock === 0;

                    return (
                        <button
                            type="button"
                            key={v.id}
                            onClick={() => onSelectVariant(v)}
                            className={`px-3.5 py-2 rounded-lg font-medium text-xs transition-colors flex items-center gap-2 border cursor-pointer ${
                                isSelected
                                    ? 'bg-ink text-white border-ink'
                                    : 'bg-paper text-ink border-hairline hover:border-ink/40'
                            } ${isOutOfStock ? 'opacity-50' : ''}`}
                        >
                            {isSelected && <Check size={13} className="text-white" />}
                            <span>{v.variant_name || v.title}</span>
                            <span className={`font-mono text-[11px] ${isSelected ? 'text-slate-300' : 'text-ink-muted'}`}>
                                ₹{v.price}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

export default VariantSelector;

import React from 'react';

const ProductCardSkeleton = () => {
    return (
        <div className="bg-stage border border-hairline rounded-xl overflow-hidden h-full flex flex-col">
            <div className="aspect-[4/3] w-full bg-paper animate-pulse border-b border-hairline" />
            <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                <div className="space-y-2.5">
                    <div className="h-3 w-1/3 bg-paper rounded animate-pulse" />
                    <div className="h-4 w-full bg-paper rounded animate-pulse" />
                    <div className="h-4 w-2/3 bg-paper rounded animate-pulse" />
                </div>
                <div className="space-y-3 pt-2">
                    <div className="h-5 w-20 bg-paper rounded animate-pulse" />
                    <div className="h-10 w-full bg-paper rounded-lg animate-pulse" />
                </div>
            </div>
        </div>
    );
};

export default ProductCardSkeleton;

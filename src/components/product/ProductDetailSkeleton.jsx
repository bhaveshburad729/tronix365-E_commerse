import React from 'react';

const ProductDetailSkeleton = () => {
    return (
        <div className="min-h-screen pt-20 sm:pt-24 pb-28 lg:pb-12 px-4 sm:px-6 lg:px-8 bg-paper">
            <div className="max-w-7xl mx-auto">
                <div className="h-8 w-64 bg-stage border border-hairline rounded-lg mb-6 animate-pulse" />
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 mt-4">
                    <div className="bg-stage border border-hairline rounded-xl h-[340px] sm:h-[460px] animate-pulse" />
                    <div className="space-y-5">
                        <div className="h-4 w-28 bg-stage rounded animate-pulse" />
                        <div className="h-9 w-3/4 bg-stage rounded animate-pulse" />
                        <div className="h-5 w-40 bg-stage rounded animate-pulse" />
                        <div className="h-12 w-36 bg-stage rounded animate-pulse" />
                        <div className="h-24 w-full bg-stage rounded-xl animate-pulse" />
                        <div className="grid grid-cols-2 gap-3 pt-2">
                            <div className="h-12 bg-stage rounded-lg animate-pulse" />
                            <div className="h-12 bg-stage rounded-lg animate-pulse" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ProductDetailSkeleton;

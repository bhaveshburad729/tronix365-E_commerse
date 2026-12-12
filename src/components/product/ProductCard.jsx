import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { ShoppingCart, Heart, Share2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useWishlist } from '../../context/WishlistContext';
import { useCart } from '../../context/CartContext';
import { useCartAnimation } from '../../context/CartAnimationContext';
import { getImageUrl } from '../../utils/imageUtils';
import { slugify } from '../../utils/slugify';
import { formatPrice } from '../../utils/priceUtils';
import Image from '../common/Image';
import ShareModal from '../common/ShareModal';

const ProductCard = ({ product }) => {
    const { toggleWishlist, isInWishlist } = useWishlist();
    const { addToCart } = useCart();
    const { animateToCart } = useCartAnimation();
    const [isShareOpen, setIsShareOpen] = useState(false);
    const isWishlisted = isInWishlist(product.id);

    const handleAddToCart = async (e) => {
        e.preventDefault();
        const buttonRect = e.currentTarget.getBoundingClientRect();
        const success = await addToCart(product);
        if (success) {
            animateToCart(buttonRect);
            toast.success(`Added ${product.title} to cart`);
        }
    };

    const handleOpenShare = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsShareOpen(true);
    };

    const handleToggleWishlist = (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleWishlist(product);
        if (isWishlisted) {
            toast.error('Removed from Wishlist');
        } else {
            toast.success('Added to Wishlist');
        }
    };

    const hasDiscount = product.mrp && Number(product.mrp) > Number(product.price);
    const discountPercent = hasDiscount
        ? Math.round(((Number(product.mrp) - Number(product.price)) / Number(product.mrp)) * 100)
        : 0;

    return (
        <>
            <article className="group bg-stage border border-hairline hover:border-ink/30 rounded-xl overflow-hidden transition-colors duration-200 h-full flex flex-col justify-between">
                {/* Studio Image Stage */}
                <div className="relative aspect-[4/3] bg-paper p-4 sm:p-5 flex items-center justify-center border-b border-hairline overflow-hidden">
                    <Link
                        to={`/product/${slugify(product.title)}`}
                        className="w-full h-full flex items-center justify-center"
                    >
                        <Image
                            src={getImageUrl(product.image)}
                            alt={product.title}
                            title={product.title}
                            width={300}
                            height={300}
                            className="max-h-full max-w-full object-contain mix-blend-multiply group-hover:scale-[1.03] transition-transform duration-300"
                        />
                    </Link>

                    {/* Quiet Top-Right Utility Actions */}
                    <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 transition-opacity">
                        <button
                            type="button"
                            onClick={handleOpenShare}
                            className="w-8 h-8 rounded-lg bg-stage/95 border border-hairline text-ink-muted hover:text-ink flex items-center justify-center transition-colors cursor-pointer"
                            title="Share Product Link"
                            aria-label={`Share ${product.title}`}
                        >
                            <Share2 size={14} />
                        </button>
                        <button
                            type="button"
                            onClick={handleToggleWishlist}
                            className={`w-8 h-8 rounded-lg bg-stage/95 border border-hairline flex items-center justify-center transition-colors cursor-pointer ${
                                isWishlisted
                                    ? 'text-red-600 border-red-200 bg-red-50'
                                    : 'text-ink-muted hover:text-ink'
                            }`}
                            title={isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
                            aria-label={isWishlisted ? `Remove ${product.title} from wishlist` : `Add ${product.title} to wishlist`}
                        >
                            <Heart size={14} fill={isWishlisted ? 'currentColor' : 'none'} />
                        </button>
                    </div>

                    {/* Out of Stock Overlay */}
                    {product.stock === 0 && (
                        <div className="absolute inset-0 bg-stage/80 flex items-center justify-center z-10">
                            <span className="font-mono text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-ink text-white">
                                Out of Stock
                            </span>
                        </div>
                    )}
                </div>

                {/* Content Details */}
                <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted mb-1.5">
                            <span className="truncate font-medium">
                                {product.category || 'Development Boards'}
                            </span>
                            {(product.sku || product.skv) && (
                                <span className="font-mono text-[10px] text-ink-muted bg-paper px-1.5 py-0.5 rounded border border-hairline shrink-0">
                                    {product.sku || product.skv}
                                </span>
                            )}
                        </div>

                        <Link to={`/product/${slugify(product.title)}`} className="block">
                            <h3 className="font-display font-medium text-sm sm:text-[15px] text-ink leading-snug line-clamp-2 group-hover:text-brand transition-colors min-h-[2.6rem]">
                                {product.title}
                            </h3>
                        </Link>

                        {/* Price */}
                        <div className="flex items-baseline flex-wrap gap-2 mt-2.5">
                            <span className="font-mono text-sm sm:text-base font-bold text-ink tabular-nums">
                                ₹{formatPrice(product.price)}
                            </span>
                            {hasDiscount && (
                                <>
                                    <span className="font-mono text-xs text-ink-muted line-through tabular-nums">
                                        ₹{formatPrice(product.mrp)}
                                    </span>
                                    <span className="font-mono text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                        -{discountPercent}%
                                    </span>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Add to Cart Button */}
                    <button
                        type="button"
                        onClick={handleAddToCart}
                        disabled={product.stock === 0}
                        className="w-full min-h-[40px] bg-ink hover:bg-brand text-white text-xs sm:text-sm font-medium py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-40 disabled:hover:bg-ink cursor-pointer"
                    >
                        <ShoppingCart size={15} />
                        <span>{product.stock === 0 ? 'Out of Stock' : 'Add to Cart'}</span>
                    </button>
                </div>
            </article>

            <ShareModal
                isOpen={isShareOpen}
                onClose={() => setIsShareOpen(false)}
                product={product}
            />
        </>
    );
};

export default ProductCard;

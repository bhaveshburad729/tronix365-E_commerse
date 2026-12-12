import React, { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ShoppingCart, Check, X as XIcon, ArrowLeft, ArrowRight, Star, ShieldCheck, Truck, Heart, Share2, FileText, Globe, Download, ExternalLink, Shield, HelpCircle, PackageCheck, Tag, Factory, Clock, Split, Zap, Copy } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useCartAnimation } from '../context/CartAnimationContext';
import { motion } from 'framer-motion';
import { products as mockProducts } from '../data/mockData';
import ReviewSection from '../components/product/ReviewSection';
import QnASection from '../components/product/QnASection';
import client from '../api/client';
import { getImageUrl } from '../utils/imageUtils';
import RelatedProducts from '../components/product/RelatedProducts';
import SEO from '../components/common/SEO';
import ProductSchema from '../components/common/ProductSchema';
import ProductFaqSchema from '../components/common/ProductFaqSchema';
import Breadcrumbs from '../components/common/Breadcrumbs';
import Image from '../components/common/Image';
import ShareModal from '../components/common/ShareModal';
import VariantSelector from '../components/product/VariantSelector';
import TowerOrderModal from '../components/towerOrder/TowerOrderModal';
import ProductDetailSkeleton from '../components/product/ProductDetailSkeleton';
import ProductImageGallery from '../components/product/ProductImageGallery';
import EstimatedDelivery from '../components/product/EstimatedDelivery';
import { slugify } from '../utils/slugify';
import { formatPrice } from '../utils/priceUtils';
import { trackViewItem } from '../utils/analytics';

const parseFeature = (feat) => {
    if (!feat) return null;
    if (typeof feat === 'object') {
        const entries = Object.entries(feat);
        if (entries.length > 0) {
            const [k, v] = entries[0];
            if (!v || v === '""') return null;
            const cleanKey = String(k).replace(/^[{\["'\s]+|[}\]"'\s:,]+$/g, '').trim();
            const cleanVal = String(v).replace(/^[{\["'\s]+|[}\]"'\s.,;]+$/g, '').trim();
            return { key: cleanKey, value: cleanVal };
        }
    }
    let str = String(feat).trim();
    // Strip curly braces, brackets, quotes, trailing dots, commas, semicolons
    str = str.replace(/^[{\["'\s]+|[}\]"'\s.,;]+$/g, '').trim();
    str = str.replace(/["']?\s*\}\.?$/g, '').trim();
    
    // Fix common unicode mojibake
    str = str.replace(/Â°/g, '°')
             .replace(/Â±/g, '±')
             .replace(/Âµ/g, 'µ')
             .replace(/â€“/g, '–')
             .replace(/â€”/g, '—');

    if (!str) return null;

    // Check if it's "Key": "Value" or Key: Value
    const kvMatch = str.match(/^["']?([^"':]+)["']?\s*:\s*["']?(.*?)["']?$/);
    if (kvMatch) {
        const key = kvMatch[1].replace(/^[{\["'\s]+|[}\]"'\s:,]+$/g, '').trim();
        let value = kvMatch[2].replace(/^[{\["'\s]+|[}\]"'\s.,;]+$/g, '').trim();
        value = value.replace(/["']?\s*\}\.?$/g, '').trim();
        if (!value || value === '""') return null;
        return { key, value };
    }

    let cleanVal = str.replace(/^[{\["'\s]+|[}\]"'\s.,;]+$/g, '').trim();
    cleanVal = cleanVal.replace(/["']?\s*\}\.?$/g, '').trim();
    return { key: null, value: cleanVal };
};

const parseProductSpecs = (specs, product) => {
    let rawObj = specs;

    // 1. If specs is a string, attempt JSON parse or regex matching
    if (typeof rawObj === 'string') {
        const cleanStr = rawObj.trim().replace(/\.$/, '');
        try {
            rawObj = JSON.parse(cleanStr);
        } catch {
            const matches = [...cleanStr.matchAll(/"([^"]+)"\s*:\s*"([^"]+)"/g)];
            if (matches.length > 0) {
                return matches.map(m => [
                    m[1].replace(/^[{"'\s]+|[}"'\s:]+$/g, '').trim(),
                    m[2].replace(/^[{"'\s]+|[}"'\s,.]+$/g, '').trim()
                ]).filter(([k, v]) => k && v);
            }
        }
    }

    // 2. If object with 1 key that holds a smashed JSON string (e.g. '{"Part Number": ...}')
    if (rawObj && typeof rawObj === 'object' && !Array.isArray(rawObj)) {
        const keys = Object.keys(rawObj);
        if (keys.length === 1) {
            const onlyKey = keys[0];
            const onlyVal = rawObj[onlyKey];
            if (onlyKey.includes('{') || String(onlyVal).includes('}') || String(onlyVal).includes(':')) {
                let fullStr = `${onlyKey}: ${onlyVal}`.trim().replace(/\.$/, '');
                if (fullStr.includes('}{')) {
                    fullStr = fullStr.split('}{')[0];
                }
                if (!fullStr.startsWith('{')) fullStr = '{' + fullStr;
                if (!fullStr.endsWith('}')) fullStr = fullStr + '}';
                try {
                    rawObj = JSON.parse(fullStr);
                } catch {
                    const matches = [...fullStr.matchAll(/"([^"]+)"\s*:\s*"([^"]+)"/g)];
                    if (matches.length > 0) {
                        return matches.map(m => [
                            m[1].replace(/^[{"'\s]+|[}"'\s:]+$/g, '').trim(),
                            m[2].replace(/^[{"'\s]+|[}"'\s,.]+$/g, '').trim()
                        ]).filter(([k, v]) => k && v);
                    }
                }
            }
        }
    }

    // 3. If array of items: [{ key, value }] or ["Key: Value"]
    if (Array.isArray(rawObj)) {
        const result = [];
        for (const item of rawObj) {
            if (Array.isArray(item) && item.length >= 2) {
                result.push([String(item[0]).trim(), String(item[1]).trim()]);
            } else if (item && typeof item === 'object') {
                const k = item.key || item.name || Object.keys(item)[0];
                const v = item.value || item.val || item[k];
                if (k && v) result.push([String(k).trim(), String(v).trim()]);
            } else if (typeof item === 'string') {
                const colonIdx = item.indexOf(':');
                if (colonIdx > 0) {
                    result.push([item.slice(0, colonIdx).trim(), item.slice(colonIdx + 1).trim()]);
                }
            }
        }
        if (result.length > 0) return result;
    }

    // 4. Normal object: clean up any residual quotes or curly braces from keys/values
    if (rawObj && typeof rawObj === 'object' && Object.keys(rawObj).length > 0) {
        const entries = Object.entries(rawObj)
            .map(([k, v]) => {
                const cleanKey = String(k)
                    .replace(/^[{"'\s]+|[}"'\s:]+$/g, '')
                    .replace(/Â°/g, '°')
                    .replace(/â€“/g, '–')
                    .trim();
                const cleanVal = String(v)
                    .replace(/^[{"'\s]+|[}"'\s,.]+$/g, '')
                    .replace(/Â°/g, '°')
                    .replace(/â€“/g, '–')
                    .trim();
                return [cleanKey, cleanVal];
            })
            .filter(([k, v]) => k && v);

        if (entries.length > 0) return entries;
    }

    // 5. Fallback rich technical specification table (so EVERY product has a pristine table)
    const fallback = [];
    if (product?.title) fallback.push(['Product Name', product.title]);
    if (product?.category) fallback.push(['Category', product.category]);
    if (product?.sku || product?.skv) fallback.push(['SKU / Part Number', product.sku || product.skv || `TRX-${product.id}`]);
    fallback.push(['Condition', '100% Brand New Genuine Component']);
    fallback.push(['Stock Availability', (product?.stock || 0) > 0 ? `${product.stock} Units In Stock` : 'Out of Stock']);
    if (product?.weight) fallback.push(['Approximate Weight', `${product.weight * 1000}g`]);
    if (product?.country_of_origin) fallback.push(['Country of Origin', product.country_of_origin]);
    fallback.push(['Procurement Mode', product?.tower_order_only ? 'Factory Tower Order' : 'Standard Delivery Stock']);
    return fallback;
};

const ProductDetails = () => {
    const { slug } = useParams();
    const navigate = useNavigate();
    const { addToCart, addBundle } = useCart();
    const { toggleWishlist, isInWishlist } = useWishlist();
    const { animateToCart } = useCartAnimation();
    const [product, setProduct] = useState(null);
    const [activeTab, setActiveTab] = useState('description');
    const [quantity, setQuantity] = useState(1);
    const [loading, setLoading] = useState(true);
    const [bundles, setBundles] = useState([]);
    const [isShareOpen, setIsShareOpen] = useState(false);
    const [isTowerModalOpen, setIsTowerModalOpen] = useState(false);
    const [requestedTowerQty, setRequestedTowerQty] = useState(10);
    const [copiedSku, setCopiedSku] = useState(false);
    const lastTrackedProductIdRef = useRef(null);

    useEffect(() => {
        if (product?.id && lastTrackedProductIdRef.current !== product.id) {
            lastTrackedProductIdRef.current = product.id;
            trackViewItem(product);
        }
    }, [product]);

    const handleCopySku = (e) => {
        if (e) e.preventDefault();
        const skuCode = product?.sku || product?.skv;
        if (!skuCode) return;
        navigator.clipboard.writeText(skuCode);
        setCopiedSku(true);
        toast.success(`Copied SKU: ${skuCode}`, { duration: 2000 });
        setTimeout(() => setCopiedSku(false), 2000);
    };


    useEffect(() => {
        const fetchProductData = async () => {
            try {
                const isId = /^\d+$/.test(slug);
                const endpoint = isId ? `/products/${slug}` : `/products/slug/${slug}`;
                let prodRes;
                try {
                    prodRes = await client.get(endpoint);
                } catch (err) {
                    if (!isId) {
                        try {
                            const cleanSlug = slug.replace(/-amp-/g, '-').replace(/-and-/g, '-');
                            prodRes = await client.get(`/products/slug/${cleanSlug}`);
                        } catch (err2) {
                            // Fallback to fuzzy search matching product words
                            const searchWords = slug.replace(/[-_]+/g, ' ').replace(/\b(and|amp|for|the|with)\b/gi, '').trim();
                            if (searchWords) {
                                const searchRes = await client.get(`/products/search?q=${encodeURIComponent(searchWords)}`);
                                if (searchRes.data && searchRes.data.length > 0) {
                                    prodRes = { data: searchRes.data[0] };
                                } else {
                                    throw err2;
                                }
                            } else {
                                throw err2;
                            }
                        }
                    } else {
                        throw err;
                    }
                }
                const productData = prodRes.data;
                setProduct(productData);

                // Fetch bundles using product ID
                const bundlesRes = await client.get(`/products/${productData.id}/bundles`).catch(() => ({ data: [] }));
                setBundles(bundlesRes.data);
            } catch (error) {
                console.warn('Backend unavailable or product fetch error, checking local fallback:', error);
                const isId = /^\d+$/.test(slug);
                let found;
                if (isId) {
                    found = mockProducts.find(p => p.id === parseInt(slug));
                } else {
                    const { slugify } = await import('../utils/slugify');
                    const targetSlug = slug.toLowerCase().replace(/_/g, '-').replace(/-amp-/g, '-').replace(/-and-/g, '-');
                    found = mockProducts.find(p => {
                        const pSlug = slugify(p.title);
                        const cleanPSlug = pSlug.replace(/-amp-/g, '-').replace(/-and-/g, '-');
                        return pSlug === slug || pSlug.replace(/_/g, '-') === targetSlug || cleanPSlug === targetSlug || (p.skv && p.skv.toLowerCase() === slug.toLowerCase());
                    });
                }
                setProduct(found || null);
            } finally {
                setLoading(false);
            }
        };

        fetchProductData();
    }, [slug]);

    const [reviewStats, setReviewStats] = useState({ average: 0, count: 0 });

    useEffect(() => {
        if (product?.id) {
            client.get(`/products/${product.id}/reviews`)
                .then(res => {
                    const data = res.data || [];
                    if (data.length > 0) {
                        const avg = data.reduce((acc, r) => acc + r.rating, 0) / data.length;
                        setReviewStats({ average: Math.round(avg * 10) / 10, count: data.length });
                    } else {
                        setReviewStats({ average: 0, count: 0 });
                    }
                })
                .catch(() => setReviewStats({ average: 0, count: 0 }));
        }
    }, [product?.id]);

    // Reopen Tower Order Modal if user just returned from logging in with a saved draft
    useEffect(() => {
        try {
            const draft = sessionStorage.getItem('tronix_tower_order_draft');
            const token = localStorage.getItem('tronix_token');
            if (draft && token) {
                const parsed = JSON.parse(draft);
                if (!parsed.product_id || (product && parsed.product_id === product.id)) {
                    setIsTowerModalOpen(true);
                }
            }
        } catch (e) {}
    }, [product]);

    // Automatically normalize URL to canonical slug if accessed via ID or mismatch
    useEffect(() => {
        if (product && product.title) {
            const canonicalSlug = slugify(product.title);
            if (slug !== canonicalSlug) {
                navigate(`/product/${canonicalSlug}`, { replace: true });
            }
        }
    }, [product, slug, navigate]);

    if (loading) {
        return <ProductDetailSkeleton />;
    }

    if (!product) {
        return (
            <div className="min-h-screen pt-24 text-center text-white">
                <p>Product not found.</p>
                <Link to="/shop" className="text-tronix-primary hover:underline mt-4 inline-block">Back to Shop</Link>
            </div>
        );
    }

    const handleSelectVariant = async (selectedVariant) => {
        if (!selectedVariant || selectedVariant.id === product.id) return;
        try {
            setLoading(true);
            const res = await client.get(`/products/${selectedVariant.id}`);
            setProduct(res.data);
            const { slugify } = await import('../utils/slugify');
            navigate(`/product/${slugify(res.data.title)}`, { replace: true });
        } catch (err) {
            console.error("Error switching variant:", err);
            toast.error("Failed to load selected variant");
        } finally {
            setLoading(false);
        }
    };

    const handleAddToCart = async (e) => {
        if (product.stock === 0) {
            toast.error('This product is currently out of stock');
            return;
        }
        const buttonRect = e?.currentTarget?.getBoundingClientRect?.();
        const safeQty = Math.max(1, parseInt(quantity, 10) || 1);
        if (String(quantity) !== String(safeQty)) {
            setQuantity(safeQty);
        }
        const success = await addToCart(product, safeQty);
        if (success && buttonRect) {
            animateToCart(buttonRect);
        }
    };

    const isPlaceholderImage = (img) => {
        return !img || img.includes('placehold.co') || img.includes('No+Image') || img.includes('No Image');
    };
    const realProductImage = isPlaceholderImage(product.image) ? null : getImageUrl(product.image);

    const canonicalProductSlug = product?.title ? slugify(product.title) : slug;
    const canonicalProductUrl = `https://www.tronix365.in/e-commerse/product/${canonicalProductSlug}`;

    return (
        <div className="min-h-screen pt-20 sm:pt-24 pb-28 lg:pb-16 px-4 sm:px-6 lg:px-8 bg-paper text-ink">
            <SEO
                title={`${product.title} | Buy Online at Best Price India`}
                description={product.description || `Buy ${product.title} online at Tronix365. Genuine ${product.category} component with fast delivery across India. Best price for ${product.title}.`}
                keywords={`${product.title}, buy ${product.title} India, ${product.category} online, electronic components, ${product.skv || product.title}, Tronix365`}
                image={realProductImage}
                url={canonicalProductUrl}
                type="product"
            />
            <ProductSchema
                name={product.title}
                description={product.description}
                image={realProductImage}
                price={product.price}
                sku={product.skv || product.sku}
                category={product.category}
                inStock={!product.tower_order_only && product.stock > 0}
                url={canonicalProductUrl}
                ratingValue={reviewStats.average}
                reviewCount={reviewStats.count}
                productId={product.id}
            />
            <ProductFaqSchema product={product} />
            <div className="max-w-7xl mx-auto">
                <Breadcrumbs category={product.category} productName={product.title} />

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 mt-4 items-start">
                    {/* Interactive Multi-Image Gallery Showcase */}
                    <motion.div
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        className="w-full"
                    >
                        <ProductImageGallery product={product} />
                    </motion.div>

                    {/* Product Info */}
                    <motion.div
                        initial={{ opacity: 0, x: 20 }}
                        animate={{ opacity: 1, x: 0 }}
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <div className="font-mono text-brand font-semibold tracking-wider uppercase text-xs">
                                {product.category}
                            </div>
                            {(product.sku || product.skv) && (
                                <button
                                    type="button"
                                    onClick={handleCopySku}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-stage hover:border-ink/40 border border-hairline text-xs font-mono text-ink-muted hover:text-ink transition-colors cursor-pointer group/sku"
                                    title="Click to copy SKU / Part Number"
                                >
                                    <Tag size={12} className="text-brand" />
                                    <span className="font-sans text-[11px]">SKU:</span>
                                    <span className="text-ink font-bold">{product.sku || product.skv}</span>
                                    {copiedSku ? (
                                        <Check size={12} className="text-emerald-600 ml-0.5" />
                                    ) : (
                                        <Copy size={12} className="opacity-50 group-hover/sku:opacity-100 transition-opacity ml-0.5" />
                                    )}
                                </button>
                            )}
                        </div>
                        <h1 className="text-2xl sm:text-3xl md:text-4xl font-display font-bold text-ink tracking-[-0.02em] mb-4 break-words">
                            {product.title}
                        </h1>

                        <div className="flex flex-wrap items-center gap-3 mb-6">
                            <div className="flex text-amber-500">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <Star
                                        key={star}
                                        size={15}
                                        fill={star <= Math.round(reviewStats.average) ? "currentColor" : "none"}
                                        className={star <= Math.round(reviewStats.average) ? "text-amber-500" : "text-slate-300"}
                                    />
                                ))}
                            </div>
                            <span className="text-ink-muted text-sm font-medium">
                                ({reviewStats.count} {reviewStats.count === 1 ? 'Review' : 'Reviews'})
                            </span>
                            {product.tower_order_only ? (
                                <span className="font-mono text-amber-800 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 border border-amber-200 rounded-md">
                                    <Factory size={12} /> Factory On-Demand Only
                                </span>
                            ) : product.stock > 0 ? (
                                <span className="font-mono text-emerald-700 text-xs font-semibold flex items-center gap-1 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                                    <Check size={13} /> In Stock ({product.stock})
                                </span>
                            ) : (
                                <span className="font-mono text-red-700 text-xs font-semibold flex items-center gap-1 bg-red-50 border border-red-200 px-2.5 py-1 rounded-md">
                                    <XIcon size={13} /> Out of Stock
                                </span>
                            )}
                        </div>

                        {/* Interactive Variant Selector */}
                        <VariantSelector
                            product={product}
                            activeVariantId={product.id}
                            onSelectVariant={handleSelectVariant}
                        />

                        <div className="flex items-baseline flex-wrap gap-3 mb-6">
                            <span className="font-mono text-3xl sm:text-4xl font-bold text-ink tabular-nums">
                                ₹{formatPrice(product.price)}
                            </span>
                            {product.mrp && Number(product.mrp) > Number(product.price) && (
                                <>
                                    <span className="font-mono text-lg text-ink-muted line-through tabular-nums">
                                        ₹{formatPrice(product.mrp)}
                                    </span>
                                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        {Math.round(((Number(product.mrp) - Number(product.price)) / Number(product.mrp)) * 100)}% OFF
                                    </span>
                                </>
                            )}
                        </div>

                        <p className="text-ink-muted text-sm sm:text-base leading-relaxed mb-6 border-b border-hairline pb-6">
                            {product.description}
                        </p>

                        {/* TOWER ORDER SOURCING ONLY MODE */}
                        {product.tower_order_only ? (
                            <div className="space-y-4 mb-8">
                                <div className="p-4 rounded-xl bg-obsidian text-white border border-hairline-dark space-y-2">
                                    <div className="flex items-center gap-2 text-amber-400 font-mono font-bold text-xs uppercase tracking-wide">
                                        <Clock size={15} /> On-Demand Manufacturing Procurement
                                    </div>
                                    <p className="text-xs text-slate-300 leading-relaxed">
                                        This component is arranged directly through our manufacturing network upon order placement. Not sold via standard warehouse stock.
                                    </p>
                                    <div className="text-xs text-slate-300 flex flex-wrap items-center gap-4 pt-1 font-mono">
                                        <span>Factory Time: <strong className="text-white">{product.factory_lead_days || 7} Days</strong></span>
                                        <span>Shipping: <strong className="text-white">{product.shipping_lead_days || 3} Days</strong></span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => {
                                        setRequestedTowerQty(Math.max(1, parseInt(quantity, 10) || 1));
                                        setIsTowerModalOpen(true);
                                    }}
                                    className="w-full min-h-[48px] font-semibold py-3.5 px-6 rounded-lg bg-obsidian hover:bg-brand text-white flex items-center justify-center gap-2.5 text-sm sm:text-base transition-colors border border-hairline-dark cursor-pointer"
                                >
                                    <Factory size={19} className="text-amber-400" />
                                    <span>Place Tower Order • Request Factory Quotation</span>
                                    <ArrowRight size={17} />
                                </button>
                            </div>
                        ) : (
                            /* STANDARD PRODUCT WITH SPLIT / TOWER ORDER CAPABILITY */
                            <div className="space-y-3 mb-8">
                                {(parseInt(quantity, 10) || 1) > (product.stock || 0) && (product.stock || 0) > 0 && (
                                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <Split size={16} className="text-amber-400 flex-shrink-0" />
                                            <span>Only <strong>{product.stock} units</strong> in warehouse stock for immediate dispatch.</span>
                                        </div>
                                        <button
                                            onClick={() => {
                                                setRequestedTowerQty(Math.max(1, parseInt(quantity, 10) || 1));
                                                setIsTowerModalOpen(true);
                                            }}
                                            className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-black font-bold rounded-lg text-xs flex-shrink-0 transition-colors"
                                        >
                                            Split / Tower Order
                                        </button>
                                    </div>
                                )}

                                <div className="space-y-3">
                                    {/* Controls & Utilities Row */}
                                    <div className="flex items-center justify-between gap-3">
                                        {/* Quantity Stepper */}
                                        <div className="flex items-center gap-2.5">
                                            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted select-none">Qty</span>
                                            <div className="flex items-center bg-stage border border-hairline rounded-lg p-0.5">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const current = parseInt(quantity, 10) || 1;
                                                        if (current > 1) {
                                                            setQuantity(current - 1);
                                                        }
                                                    }}
                                                    disabled={product.stock === 0 || (parseInt(quantity, 10) || 1) <= 1}
                                                    className={`w-9 h-9 min-w-[36px] rounded-md flex items-center justify-center font-bold text-base transition-colors ${
                                                        product.stock === 0 || (parseInt(quantity, 10) || 1) <= 1
                                                            ? 'text-slate-300 cursor-not-allowed'
                                                            : 'text-ink hover:bg-paper cursor-pointer'
                                                    }`}
                                                    aria-label="Decrease quantity"
                                                >
                                                    -
                                                </button>
                                                <input
                                                    type="text"
                                                    inputMode="numeric"
                                                    pattern="[0-9]*"
                                                    value={quantity}
                                                    disabled={product.stock === 0}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        if (val === '') {
                                                            setQuantity('');
                                                            return;
                                                        }
                                                        if (!/^\d+$/.test(val)) return;

                                                        const normalized = val.length > 1 && val.startsWith('0')
                                                            ? String(parseInt(val, 10))
                                                            : val;

                                                        const parsed = parseInt(normalized, 10);
                                                        if (isNaN(parsed)) return;

                                                        const maxStock = product.stock || 0;
                                                        if (maxStock > 0 && parsed > maxStock) {
                                                            toast.error(`Only ${maxStock} items available in stock. For bulk orders, use Tower Order below!`, { id: 'pd-stock-limit' });
                                                            setQuantity(maxStock);
                                                        } else {
                                                            setQuantity(normalized);
                                                        }
                                                    }}
                                                    onBlur={() => {
                                                        const maxStock = product.stock || 0;
                                                        const parsed = parseInt(quantity, 10);
                                                        if (!quantity || isNaN(parsed) || parsed < 1) {
                                                            setQuantity(1);
                                                        } else if (maxStock > 0 && parsed > maxStock) {
                                                            toast.error(`Only ${maxStock} items available in stock.`, { id: 'pd-stock-limit' });
                                                            setQuantity(maxStock);
                                                        } else {
                                                            setQuantity(parsed);
                                                        }
                                                    }}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.currentTarget.blur();
                                                        }
                                                    }}
                                                    className="w-12 py-1 text-center text-ink font-mono font-bold text-sm bg-transparent border-x border-hairline focus:outline-none tabular-nums"
                                                    aria-label="Quantity"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const current = parseInt(quantity, 10) || 0;
                                                        const maxStock = product.stock || 0;
                                                        if (maxStock > 0 && current >= maxStock) {
                                                            toast.error(`Only ${maxStock} items available in stock`, { id: 'pd-stock-limit' });
                                                        } else {
                                                            setQuantity(current + 1);
                                                        }
                                                    }}
                                                    disabled={product.stock === 0 || (product.stock > 0 && (parseInt(quantity, 10) || 1) >= product.stock)}
                                                    className={`w-9 h-9 min-w-[36px] rounded-md flex items-center justify-center font-bold text-base transition-colors ${
                                                        product.stock === 0 || (product.stock > 0 && (parseInt(quantity, 10) || 1) >= product.stock)
                                                            ? 'text-slate-300 cursor-not-allowed'
                                                            : 'text-ink hover:bg-paper cursor-pointer'
                                                    }`}
                                                    aria-label="Increase quantity"
                                                >
                                                    +
                                                </button>
                                            </div>
                                        </div>

                                        {/* Wishlist & Share Action Buttons */}
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    toggleWishlist(product);
                                                    if (isInWishlist(product.id)) {
                                                        toast.error('Removed from Wishlist');
                                                    } else {
                                                        toast.success('Added to Wishlist');
                                                    }
                                                }}
                                                className={`w-10 h-10 min-w-[40px] min-h-[40px] rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                                                    isInWishlist(product.id)
                                                        ? 'bg-red-50 border-red-200 text-red-600'
                                                        : 'border-hairline bg-stage hover:border-ink/40 text-ink'
                                                }`}
                                                title={isInWishlist(product.id) ? 'Remove from Wishlist' : 'Add to Wishlist'}
                                                aria-label={isInWishlist(product.id) ? 'Remove from Wishlist' : 'Add to Wishlist'}
                                            >
                                                <Heart size={18} fill={isInWishlist(product.id) ? "currentColor" : "none"} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setIsShareOpen(true)}
                                                className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-lg border border-hairline bg-stage hover:border-ink/40 text-ink flex items-center justify-center transition-colors cursor-pointer"
                                                title="Share Product"
                                                aria-label="Share Product"
                                            >
                                                <Share2 size={18} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Primary CTA Action Buttons */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                        <button
                                            type="button"
                                            onClick={handleAddToCart}
                                            disabled={product.stock === 0}
                                            className={`w-full min-h-[48px] font-semibold py-3 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm ${
                                                product.stock > 0
                                                    ? 'bg-ink text-white hover:bg-slate-800 cursor-pointer'
                                                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                            }`}
                                        >
                                            <ShoppingCart size={17} />
                                            <span>{product.stock > 0 ? 'Add to Cart' : 'Out of Stock'}</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={async () => {
                                                if (product.stock === 0) {
                                                    toast.error('This product is currently out of stock');
                                                    return;
                                                }
                                                const currentQty = Math.max(1, parseInt(quantity, 10) || 1);
                                                if (String(quantity) !== String(currentQty)) {
                                                    setQuantity(currentQty);
                                                }
                                                const success = await addToCart(product, currentQty);
                                                if (success) {
                                                    navigate('/cart');
                                                }
                                            }}
                                            disabled={product.stock === 0}
                                            className={`w-full min-h-[48px] font-semibold py-3 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm ${
                                                product.stock > 0
                                                    ? 'bg-brand hover:bg-brand-hover text-white cursor-pointer'
                                                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                            }`}
                                        >
                                            <Zap size={17} />
                                            <span>{product.stock > 0 ? 'Buy Now' : 'Out of Stock'}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* B2B Tower Order Card */}
                                <div className="rounded-xl border border-hairline-dark bg-obsidian text-white p-4">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div className="flex items-start gap-3">
                                            <div className="w-10 h-10 rounded-lg bg-obsidian-elevated border border-hairline-dark flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
                                                <Factory size={18} />
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-display text-white font-semibold text-sm">
                                                        Need Wholesale or Factory Pricing?
                                                    </span>
                                                    <span className="font-mono px-2 py-0.5 rounded bg-obsidian-elevated border border-hairline-dark text-amber-400 text-[10px] font-bold uppercase tracking-wider">
                                                        B2B Tower Order
                                                    </span>
                                                </div>
                                                <p className="text-xs text-slate-400 mt-1">
                                                    Request bulk quantities, target pricing, or split stock with direct factory indent.
                                                </p>
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                setRequestedTowerQty((parseInt(quantity, 10) || 1) > (product.stock || 0) ? (parseInt(quantity, 10) || 1) : Math.max(10, (product.stock || 0) * 2));
                                                setIsTowerModalOpen(true);
                                            }}
                                            className="px-4 py-2.5 min-h-[40px] rounded-lg bg-amber-400 hover:bg-amber-300 text-obsidian font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                                        >
                                            <span>Place Tower Order</span>
                                            <ArrowRight size={14} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Pincode Delivery Estimator */}
                        <EstimatedDelivery />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="flex items-center gap-3 p-4 border border-hairline rounded-xl bg-stage">
                                <Truck className="text-ink shrink-0" size={20} />
                                <div>
                                    <div className="text-ink font-medium text-sm">Fast Delivery</div>
                                    <div className="text-ink-muted text-xs">Next Day Delivery in Pune</div>
                                </div>
                            </div>
                            <div className="flex items-center gap-3 p-4 border border-hairline rounded-xl bg-stage">
                                <ShieldCheck className="text-ink shrink-0" size={20} />
                                <div>
                                    <div className="text-ink font-medium text-sm">100% Genuine</div>
                                    <div className="text-ink-muted text-xs">Quality Tested Component</div>
                                </div>
                            </div>
                        </div>

                        {/* Bundles Section */}
                        {bundles.length > 0 && (
                            <div className="mt-8 pt-8 border-t border-hairline">
                                <h3 className="font-display text-lg font-semibold text-ink mb-4 flex items-center gap-2">
                                    <ShoppingCart className="text-brand" size={18} />
                                    Buy Together &amp; Save
                                </h3>
                                <div className="space-y-3">
                                    {bundles.map(bundle => (
                                        <div key={bundle.id} className="bg-stage border border-hairline rounded-xl p-4 hover:border-ink/30 transition-colors">
                                            <div className="flex justify-between items-start mb-3">
                                                <div>
                                                    <h4 className="font-display text-ink font-semibold text-sm">{bundle.name}</h4>
                                                    <p className="text-xs text-ink-muted mt-0.5">{bundle.description}</p>
                                                </div>
                                                <div className="text-right font-mono">
                                                    <span className="text-xs text-ink-muted line-through block">₹{formatPrice(bundle.original_price)}</span>
                                                    <span className="text-base font-bold text-ink">₹{formatPrice(bundle.bundle_price)}</span>
                                                </div>
                                            </div>
                                            <div className="flex items-center justify-between gap-4">
                                                <div className="flex -space-x-2 overflow-hidden">
                                                    {bundle.products.map(bp => (
                                                        <div key={bp.id || bp.product_id} className="inline-block h-8 w-8 rounded-lg border border-hairline bg-paper p-1" title={bp.product?.title}>
                                                            <img src={getImageUrl(bp.product?.image)} alt={bp.product?.title || 'Bundle item'} width={32} height={32} loading="lazy" decoding="async" className="h-full w-full object-contain mix-blend-multiply" />
                                                        </div>
                                                    ))}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => addBundle(bundle.id)}
                                                    className="bg-ink hover:bg-brand text-white text-xs font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
                                                >
                                                    Add Deal
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </motion.div>
                </div>

                {/* 6 Interactive Product Dossier Tabs */}
                <div className="mt-14 sm:mt-16">
                    <div className="flex items-center gap-6 sm:gap-8 border-b border-hairline mb-6 overflow-x-auto scrollbar-none pb-0.5">
                        {[
                            { id: 'description', label: 'Description', icon: FileText },
                            { id: 'specs', label: 'Specification', icon: Tag },
                            { id: 'reviews', label: 'Reviews', icon: Star },
                            { id: 'qna', label: 'QnA', icon: HelpCircle },
                            { id: 'attachments', label: 'Attachments', icon: Download },
                            { id: 'origin', label: 'Country Of Origin', icon: Globe }
                        ].map((tab) => {
                            const IconComponent = tab.icon;
                            const isActive = activeTab === tab.id;
                            return (
                                <button
                                    type="button"
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`pb-3.5 text-sm font-semibold transition-colors relative flex items-center gap-2 shrink-0 cursor-pointer ${
                                        isActive ? 'text-brand' : 'text-ink-muted hover:text-ink'
                                    }`}
                                >
                                    <IconComponent size={15} />
                                    <span>{tab.label}</span>
                                    {isActive && (
                                        <motion.div layoutId="tabUnderline" className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand" />
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* Tab Panels */}
                    <div className="bg-stage rounded-xl p-5 sm:p-8 border border-hairline overflow-hidden">
                        {/* TAB 1: Description Panel */}
                        {activeTab === 'description' && (() => {
                            // Clean and normalize features
                            const rawFeatures = product.features || [];
                            const cleanFeatures = (Array.isArray(rawFeatures) ? rawFeatures : [rawFeatures])
                                .map(feat => parseFeature(feat))
                                .filter(Boolean);

                            // Clean Package Includes (Filter out any Safety Manual or Start Guide)
                            const rawIncludes = (product.package_includes && product.package_includes.length > 0)
                                ? product.package_includes
                                : [`1x ${product.title}`];
                            const filteredIncludes = rawIncludes.filter(item => {
                                const lower = String(item).toLowerCase();
                                return !lower.includes('quick start') && !lower.includes('safety manual') && !lower.includes('start guide') && !lower.includes('manual');
                            });
                            const finalPackageIncludes = filteredIncludes.length > 0 ? filteredIncludes : [`1x ${product.title}`];

                            return (
                                <div className="space-y-8 text-ink-muted leading-relaxed text-sm">
                                    {/* Main Description Intro Paragraph */}
                                    {product.description && (
                                        <div>
                                            <p className="text-ink text-sm sm:text-base leading-relaxed">
                                                {product.description}
                                            </p>
                                        </div>
                                    )}

                                    {/* 1. KEY FEATURES FIRST */}
                                    {cleanFeatures.length > 0 && (
                                        <div className="space-y-3 pt-4 border-t border-hairline">
                                            <h4 className="font-display text-ink font-semibold text-base flex items-center gap-2">
                                                <Check className="text-emerald-600" size={17} /> Key Features
                                            </h4>
                                            <ol className="list-decimal list-inside space-y-2 pl-1 text-ink-muted">
                                                {cleanFeatures.map((feat, idx) => (
                                                    <li key={idx} className="leading-snug">
                                                        {feat.key ? (
                                                            <span>
                                                                <strong className="text-ink font-semibold">{feat.key}:</strong>{' '}
                                                                <span>{feat.value}</span>
                                                            </span>
                                                        ) : (
                                                            <span>{feat.value}</span>
                                                        )}
                                                    </li>
                                                ))}
                                            </ol>
                                        </div>
                                    )}
                                    {/* 2. PACKAGE INCLUDES (NO SAFETY MANUAL) */}
                                    <div className="space-y-3 pt-4 border-t border-hairline">
                                        <h4 className="font-display text-ink font-semibold text-base flex items-center gap-2">
                                            <Truck className="text-ink" size={17} /> Package Includes
                                        </h4>
                                        <div className="space-y-1.5 pl-1 text-ink font-medium">
                                            {finalPackageIncludes.map((item, idx) => (
                                                <div key={idx} className="flex items-center gap-2">
                                                    <div className="w-1.5 h-1.5 rounded-full bg-brand" />
                                                    <span>{item}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            );
                        })()}

                        {/* TAB 2: Specification Panel (TABLE FORMAT) */}
                        {activeTab === 'specs' && (() => {
                            const specsList = parseProductSpecs(product.specs, product);

                            return (
                                <div className="overflow-hidden rounded-lg border border-hairline bg-stage">
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-sm border-collapse">
                                            <thead>
                                                <tr className="border-b border-hairline bg-paper text-ink-muted font-mono text-xs uppercase tracking-wider">
                                                    <th scope="col" className="px-5 py-3 font-bold w-1/3 sm:w-1/4">Specification</th>
                                                    <th scope="col" className="px-5 py-3 font-bold">Details</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-hairline">
                                                {specsList.map(([key, value], idx) => (
                                                    <tr 
                                                        key={idx} 
                                                        className={idx % 2 === 0 ? 'bg-stage' : 'bg-paper/60'}
                                                    >
                                                        <td className="px-5 py-3 text-ink-muted font-medium text-xs sm:text-sm border-r border-hairline whitespace-nowrap sm:whitespace-normal">
                                                            {key}
                                                        </td>
                                                        <td className="px-5 py-3 font-mono text-ink font-semibold text-xs sm:text-sm">
                                                            {String(value)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            );
                        })()}

                        {/* TAB 3: Reviews Panel */}
                        {activeTab === 'reviews' && (
                            <ReviewSection productId={product.id} onStatsChange={(newStats) => setReviewStats(newStats)} />
                        )}

                        {/* TAB 5: QnA Panel */}
                        {activeTab === 'qna' && (
                            <QnASection productId={product.id} />
                        )}

                        {/* TAB 6: Attachments Panel */}
                        {activeTab === 'attachments' && (
                            <div className="space-y-4">
                                {(product.attachments && product.attachments.length > 0) ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {product.attachments.map((att, idx) => (
                                            <a
                                                key={idx}
                                                href={typeof att === 'object' ? att.url : att}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="p-4 rounded-xl bg-paper border border-hairline hover:border-ink/40 flex items-center justify-between transition-colors group"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 rounded-lg bg-stage border border-hairline text-brand flex items-center justify-center font-bold">
                                                        <Download size={18} />
                                                    </div>
                                                    <div>
                                                        <h5 className="text-xs font-semibold text-ink group-hover:text-brand transition-colors">
                                                            {typeof att === 'object' ? (att.name || att.title || 'PDF Attachment') : 'Download Datasheet PDF'}
                                                        </h5>
                                                        <span className="text-[11px] text-ink-muted">PDF Technical Document</span>
                                                    </div>
                                                </div>
                                                <Download size={16} className="text-ink-muted group-hover:text-ink transition-colors" />
                                            </a>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="p-6 rounded-xl bg-paper border border-hairline text-center space-y-3">
                                        <Download className="mx-auto text-brand" size={28} />
                                        <h4 className="font-display text-sm font-semibold text-ink">Datasheet &amp; Technical Documentation</h4>
                                        <p className="text-xs text-ink-muted max-w-md mx-auto">
                                            Official PDF schematics, pinout diagrams, and software library code samples are available for instant download.
                                        </p>
                                        <a
                                            href={`https://docs.tronix365.in/datasheet-${product.id}.pdf`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-2 px-5 py-2.5 bg-ink hover:bg-brand text-white font-medium text-xs rounded-lg transition-colors"
                                        >
                                            <Download size={14} /> Download Technical Datasheet (PDF)
                                        </a>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* TAB 7: Country Of Origin Panel */}
                        {activeTab === 'origin' && (
                            <div className="flex items-center gap-4 p-5 rounded-xl bg-paper border border-hairline">
                                <div className="w-11 h-11 rounded-lg bg-stage border border-hairline flex items-center justify-center text-ink shrink-0">
                                    <Globe size={20} />
                                </div>
                                <div>
                                    <span className="font-mono text-[10px] uppercase font-bold tracking-wider text-ink-muted block">Country Of Origin</span>
                                    <h4 className="font-display text-base font-semibold text-ink">
                                        {product.country_of_origin || "India (Designed & Assembled)"}
                                    </h4>
                                    <p className="text-xs text-ink-muted mt-0.5">
                                        Complies with ISO 9001 quality standards and Indian RoHS electronics safety guidelines.
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Recommendations Section */}
                <RelatedProducts productId={product.id} category={product.category} />
            </div>

            {/* Mobile Sticky Action Bar */}
            <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-stage border-t border-hairline px-4 py-3 safe-area-bottom">
                <div className="max-w-md mx-auto flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <span className="font-mono text-[10px] uppercase font-bold text-ink-muted block tracking-wider">Price</span>
                        <div className="font-mono text-lg font-bold text-ink leading-tight flex items-baseline gap-2 tabular-nums">
                            <span>₹{formatPrice(product.price)}</span>
                            {product.mrp && Number(product.mrp) > Number(product.price) && (
                                <span className="text-xs text-ink-muted line-through font-normal">
                                    ₹{formatPrice(product.mrp)}
                                </span>
                            )}
                        </div>
                        {product.stock > 0 && !product.tower_order_only ? (
                            <span className="font-mono text-[10px] text-emerald-700 font-medium">In Stock</span>
                        ) : product.tower_order_only ? (
                            <span className="font-mono text-[10px] text-amber-700 font-medium">Tower Order</span>
                        ) : (
                            <span className="font-mono text-[10px] text-red-600 font-medium">Out of Stock</span>
                        )}
                    </div>

                    <div className="flex items-center gap-2 flex-1 justify-end">
                        {product.tower_order_only ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setRequestedTowerQty(Math.max(1, parseInt(quantity, 10) || 1));
                                    setIsTowerModalOpen(true);
                                }}
                                className="w-full min-h-[44px] bg-obsidian hover:bg-brand text-white font-semibold py-2.5 px-4 rounded-lg text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Factory size={15} className="text-amber-400" />
                                <span>Tower Order</span>
                            </button>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    onClick={handleAddToCart}
                                    disabled={product.stock === 0}
                                    className={`min-h-[44px] py-2.5 px-3.5 rounded-lg border font-medium text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors ${
                                        product.stock > 0
                                            ? 'bg-paper border-hairline text-ink hover:border-ink/40 cursor-pointer'
                                            : 'bg-slate-100 border-hairline text-slate-400 cursor-not-allowed'
                                    }`}
                                    aria-label="Add to cart"
                                >
                                    <ShoppingCart size={15} />
                                    <span>Add{quantity && Number(quantity) > 1 ? ` (${quantity})` : ''}</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={async () => {
                                        if (product.stock === 0) {
                                            toast.error('This product is currently out of stock');
                                            return;
                                        }
                                        const currentQty = Math.max(1, parseInt(quantity, 10) || 1);
                                        if (String(quantity) !== String(currentQty)) {
                                            setQuantity(currentQty);
                                        }
                                        const success = await addToCart(product, currentQty);
                                        if (success) {
                                            navigate('/cart');
                                        }
                                    }}
                                    disabled={product.stock === 0}
                                    className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-lg font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors ${
                                        product.stock > 0
                                            ? 'bg-brand text-white hover:bg-brand-hover cursor-pointer'
                                            : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                    }`}
                                >
                                    <Zap size={15} />
                                    <span>{product.stock > 0 ? 'Buy Now' : 'Out of Stock'}</span>
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* Share Modal */}
            <ShareModal
                isOpen={isShareOpen}
                onClose={() => setIsShareOpen(false)}
                product={product}
            />

            {/* Tower Order Sourcing & Bulk Modal */}
            <TowerOrderModal
                isOpen={isTowerModalOpen}
                onClose={() => setIsTowerModalOpen(false)}
                product={product}
                initialQty={requestedTowerQty}
            />
        </div>
    );
};


export default ProductDetails;

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import ProductCard from './ProductCard';
import ProductCardSkeleton from './ProductCardSkeleton';
import client from '../../api/client';
import { Sparkles } from 'lucide-react';
import { products as mockProducts } from '../../data/mockData';

const RelatedProducts = ({ productId, category }) => {
    const [recommendations, setRecommendations] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchRecommendations = async () => {
            setLoading(true);
            try {
                // Primary endpoint: backend category recommendation algorithm
                const response = await client.get(`/products/recommendations/${productId}`);
                let list = response.data || [];

                // If backend recommendations are fewer than 3, fallback fetch by category
                if (list.length < 3 && category) {
                    const catRes = await client.get('/products', {
                        params: { category, limit: 8 }
                    });
                    const catProducts = (catRes.data || []).filter(p => p.id !== productId);
                    
                    // Merge unique products
                    const existingIds = new Set(list.map(p => p.id));
                    for (const p of catProducts) {
                        if (!existingIds.has(p.id) && p.id !== productId) {
                            list.push(p);
                            existingIds.add(p.id);
                        }
                        if (list.length >= 4) break;
                    }
                }

                setRecommendations(list.slice(0, 4));
            } catch (error) {
                console.warn("Error fetching recommendations, using category fallback:", error);
                // Fallback to local mock data matching category
                const localSameCategory = mockProducts.filter(
                    p => p.id !== productId && (!category || p.category?.toLowerCase() === category.toLowerCase())
                );
                const localFallback = localSameCategory.length >= 3 
                    ? localSameCategory 
                    : mockProducts.filter(p => p.id !== productId);
                setRecommendations(localFallback.slice(0, 4));
            } finally {
                setLoading(false);
            }
        };

        if (productId) {
            fetchRecommendations();
        }
    }, [productId, category]);

    if (loading) {
        return (
            <section className="mt-16 border-t border-hairline pt-12">
                <div className="mb-8">
                    <h2 className="text-xl sm:text-2xl font-display font-semibold text-ink">
                        Related Components{category ? ` in ${category}` : ''}
                    </h2>
                    <p className="text-xs sm:text-sm text-ink-muted mt-1">
                        Complementary parts and modules in the same category.
                    </p>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                    {[...Array(4)].map((_, i) => (
                        <ProductCardSkeleton key={i} />
                    ))}
                </div>
            </section>
        );
    }

    if (recommendations.length === 0) return null;

    return (
        <section className="mt-16 border-t border-hairline pt-12">
            <div className="mb-8">
                <h2 className="text-xl sm:text-2xl font-display font-semibold text-ink">
                    Related Components{category ? ` in ${category}` : ''}
                </h2>
                <p className="text-xs sm:text-sm text-ink-muted mt-1">
                    Complementary parts and modules in the same category.
                </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                {recommendations.slice(0, 4).map((product) => (
                    <ProductCard key={product.id} product={product} />
                ))}
            </div>
        </section>
    );
};

export default RelatedProducts;

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import ProductCard from '../product/ProductCard';
import ProductCardSkeleton from '../product/ProductCardSkeleton';
import client from '../../api/client';
import { products as fallbackProducts } from '../../data/mockData';

const FeaturedProducts = () => {
    const [featuredProducts, setFeaturedProducts] = React.useState([]);
    const [loading, setLoading] = React.useState(true);

    React.useEffect(() => {
        const fetchFeatured = async () => {
            try {
                const response = await client.get('/products?limit=4');
                if (Array.isArray(response.data) && response.data.length > 0) {
                    setFeaturedProducts(response.data);
                } else {
                    setFeaturedProducts(fallbackProducts.slice(0, 4));
                }
            } catch (error) {
                console.error('Error fetching featured products:', error);
                setFeaturedProducts(fallbackProducts.slice(0, 4));
            } finally {
                setLoading(false);
            }
        };
        fetchFeatured();
    }, []);

    return (
        <section className="py-16 md:py-24 bg-paper text-ink border-b border-hairline">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-10 gap-4">
                    <div>
                        <h2 className="font-display font-semibold text-2xl sm:text-3xl tracking-[-0.02em] text-ink">
                            Featured hardware
                        </h2>
                        <p className="text-ink-muted text-sm sm:text-base mt-2 max-w-xl">
                            In-stock microcontrollers, sensors, and modules ready for dispatch.
                        </p>
                    </div>
                    <Link
                        to="/shop"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink hover:text-brand transition-colors shrink-0"
                    >
                        <span>View all products</span>
                        <ArrowRight size={15} />
                    </Link>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                    {loading
                        ? [...Array(4)].map((_, i) => <ProductCardSkeleton key={i} />)
                        : featuredProducts.map((product) => (
                              <div key={product.id} className="h-full">
                                  <ProductCard product={product} />
                              </div>
                          ))}
                </div>
            </div>
        </section>
    );
};

export default FeaturedProducts;

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Star } from 'lucide-react';
import client from '../../api/client';

const CustomerReviews = () => {
    const [reviews, setReviews] = useState([]);

    useEffect(() => {
        client
            .get('/reviews/latest')
            .then(({ data }) =>
                setReviews(data.filter((review) => !review.product_id).slice(0, 6))
            )
            .catch(() => {});
    }, []);

    if (!reviews.length) return null;

    return (
        <section className="py-16 md:py-24 bg-stage text-ink border-b border-hairline">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
                    <div>
                        <h2 className="font-display font-semibold text-2xl sm:text-3xl tracking-[-0.02em] text-ink">
                            Trusted by makers across India
                        </h2>
                        <p className="text-sm sm:text-base text-ink-muted mt-2">
                            Verified customer feedback shared with Tronix365.
                        </p>
                    </div>
                    <a
                        href="https://www.google.com/search?q=Tronix365+reviews"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink hover:text-brand transition-colors shrink-0"
                    >
                        <span>Google reviews</span>
                        <ArrowRight size={15} />
                    </a>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                    {reviews.map((review) => (
                        <article
                            key={review.id}
                            className="rounded-xl border border-hairline bg-paper p-5 sm:p-6 flex flex-col justify-between min-h-48"
                        >
                            <div>
                                <div className="flex text-amber-500 gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
                                    {Array.from({ length: 5 }, (_, index) => (
                                        <Star
                                            key={index}
                                            size={14}
                                            fill={index < review.rating ? 'currentColor' : 'none'}
                                            className={index < review.rating ? 'text-amber-500' : 'text-slate-300'}
                                        />
                                    ))}
                                </div>
                                <p className="text-sm sm:text-[15px] text-ink leading-relaxed mt-4">
                                    “{review.comment}”
                                </p>
                            </div>

                            <div className="flex items-center justify-between gap-3 mt-5 pt-4 border-t border-hairline">
                                <div>
                                    <p className="font-display text-ink font-semibold text-sm">
                                        {review.user_name}
                                    </p>
                                    <p className="font-mono text-[11px] text-ink-muted mt-0.5">
                                        {review.source || 'Customer'}
                                        {review.created_at
                                            ? ` · ${new Date(review.created_at).toLocaleDateString('en-IN', {
                                                  month: 'short',
                                                  year: 'numeric',
                                              })}`
                                            : ''}
                                    </p>
                                </div>
                                {review.source_url && (
                                    <a
                                        href={review.source_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-xs font-medium text-brand hover:underline"
                                    >
                                        Original
                                    </a>
                                )}
                            </div>
                        </article>
                    ))}
                </div>

                <div className="mt-8">
                    <Link
                        to="/shop"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink transition-colors"
                    >
                        <span>Browse components</span>
                        <ArrowRight size={14} />
                    </Link>
                </div>
            </div>
        </section>
    );
};

export default CustomerReviews;

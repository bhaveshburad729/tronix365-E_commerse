import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Star, Quote } from 'lucide-react';
import client from '../../api/client';

const CustomerReviews = () => {
    const [reviews, setReviews] = useState([]);
    useEffect(() => {
        client.get('/reviews/latest').then(({ data }) => setReviews(data.filter((review) => !review.product_id).slice(0, 6))).catch(() => {});
    }, []);
    if (!reviews.length) return null;
    return <section className="py-20 border-y border-white/5 bg-gradient-to-b from-white/[0.025] to-transparent">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 mb-10">
                <div><p className="text-xs uppercase tracking-[.25em] text-violet-300 mb-2">From our customers</p><h2 className="text-3xl md:text-4xl font-display font-bold text-white">Trusted by makers across India</h2><p className="text-gray-400 mt-2">Real customer feedback shared with Tronix365.</p></div>
                <a href="https://www.google.com/search?q=Tronix365+reviews" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm text-violet-300 hover:text-white">Find us on Google <ArrowRight size={16} /></a>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {reviews.map((review) => <article key={review.id} className="rounded-2xl border border-white/10 bg-tronix-card/60 p-5 flex flex-col min-h-52">
                    <div className="flex items-center justify-between"><div className="flex text-amber-400">{Array.from({ length: 5 }, (_, index) => <Star key={index} size={15} fill={index < review.rating ? 'currentColor' : 'none'} />)}</div><Quote size={18} className="text-violet-300/70" /></div>
                    <p className="text-gray-200 leading-relaxed mt-4 flex-1">“{review.comment}”</p>
                    <div className="flex items-center justify-between gap-3 mt-5 pt-4 border-t border-white/5"><div><p className="text-white font-semibold text-sm">{review.user_name}</p><p className="text-xs text-gray-500">{review.source || 'Customer'}{review.created_at ? ` · ${new Date(review.created_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}` : ''}</p></div>{review.source_url && <a href={review.source_url} target="_blank" rel="noreferrer" className="text-xs text-violet-300 hover:text-white">Original</a>}</div>
                </article>)}
            </div>
            <div className="text-center mt-8"><Link to="/shop" className="text-sm text-gray-400 hover:text-white">Browse our electronics store <ArrowRight size={14} className="inline ml-1" /></Link></div>
        </div>
    </section>;
};

export default CustomerReviews;

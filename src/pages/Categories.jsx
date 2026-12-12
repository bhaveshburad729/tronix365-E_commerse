import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import CategoryGrid from '../components/home/CategoryGrid';
import SEO from '../components/common/SEO';

const Categories = () => {
    return (
        <div className="min-h-screen pt-16 bg-paper text-ink">
            <SEO
                title="Browse Components Categories"
                description="Find the perfect microcontrollers, development boards, sensors, and robotics parts for your project categorized for easy browsing."
                keywords="electronics categories, sensors, microcontrollers, motors, batteries"
                url="https://www.tronix365.in/e-commerse/categories"
            />
            <div className="py-12 md:py-16 px-4 sm:px-6 lg:px-8 bg-obsidian text-white border-b border-hairline-dark">
                <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                    <div>
                        <h1 className="font-display font-bold text-3xl sm:text-4xl md:text-5xl tracking-[-0.025em] text-white">
                            Component Categories
                        </h1>
                        <p className="text-slate-400 max-w-2xl mt-3 text-sm sm:text-base leading-relaxed">
                            Browse microcontrollers, sensors, modules, power, and robotics hardware organized by engineering family.
                        </p>
                    </div>
                    <Link
                        to="/shop"
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-medium transition-colors shrink-0 self-start sm:self-auto"
                    >
                        <span>Shop All Components</span>
                        <ArrowRight size={16} />
                    </Link>
                </div>
            </div>

            <CategoryGrid />
        </div>
    );
};

export default Categories;

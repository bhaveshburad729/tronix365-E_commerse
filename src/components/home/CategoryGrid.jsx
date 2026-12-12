import React from 'react';
import { Package, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCategories } from '../../hooks/useCategories';
import { ICON_MAP } from '../admin/CategoryTable';

const CATEGORY_ICON_DEFAULTS = {
    wheels: 'Disc',
    wheel: 'Disc',
    socket: 'Plug',
    sockets: 'Plug',
    miscellaneous: 'Shapes',
    misc: 'Shapes',
    modules: 'Cpu',
    module: 'Cpu',
    connector: 'Cable',
    connectors: 'Cable',
    keypad: 'Keyboard',
    keypads: 'Keyboard',
    switches: 'ToggleLeft',
    switch: 'ToggleLeft',
    cables: 'Cable',
    cable: 'Cable',
    other: 'MoreHorizontal',
    led: 'Sun',
    relays: 'ToggleLeft',
    relay: 'ToggleLeft',
    motors: 'Zap',
    motor: 'Zap',
    sensors: 'Wifi',
    sensor: 'Wifi',
    displays: 'Monitor',
    display: 'Monitor',
    battery: 'Battery',
    batteries: 'Battery',
    'development boards': 'CircuitBoard',
};

const resolveCategoryIcon = (cat) => {
    const norm = (cat.name || '').toLowerCase().trim();
    let iconKey = cat.icon;
    if (!iconKey || iconKey === 'Package' || !ICON_MAP[iconKey]) {
        iconKey = CATEGORY_ICON_DEFAULTS[norm] || iconKey || 'Shapes';
    }
    return ICON_MAP[iconKey] || ICON_MAP['Shapes'] || Package;
};

const CategoryGrid = () => {
    const { categories } = useCategories();
    const activeCategories = categories.filter((c) => c.is_active !== false);

    return (
        <section className="py-16 md:py-24 bg-stage text-ink border-b border-hairline">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
                    <div>
                        <h2 className="font-display font-semibold text-2xl sm:text-3xl tracking-[-0.02em] text-ink">
                            Browse by component
                        </h2>
                        <p className="text-sm sm:text-base text-ink-muted mt-2 max-w-xl">
                            Organized by hardware family for quick BOM lookup and prototyping.
                        </p>
                    </div>
                    <Link
                        to="/shop"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink hover:text-brand transition-colors shrink-0"
                    >
                        <span>Full catalog</span>
                        <ArrowRight size={15} />
                    </Link>
                </div>

                {activeCategories.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 border-t border-l border-hairline">
                        {activeCategories.map((cat) => {
                            const IconComponent = resolveCategoryIcon(cat);
                            const slug = cat.name.toLowerCase().replace(/\s+/g, '-');
                            return (
                                <Link
                                    to={`/category/${slug}`}
                                    key={cat.id || cat.name}
                                    className="group p-5 sm:p-6 bg-stage hover:bg-paper border-r border-b border-hairline flex items-center gap-4 transition-colors"
                                >
                                    <div className="w-10 h-10 rounded-lg bg-paper border border-hairline flex items-center justify-center text-ink group-hover:border-brand/40 group-hover:text-brand transition-colors shrink-0">
                                        <IconComponent size={18} />
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="font-display font-medium text-sm sm:text-base text-ink group-hover:text-brand transition-colors capitalize truncate">
                                            {cat.name}
                                        </h3>
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-l border-hairline">
                        {['Development Boards', 'Sensors', 'Modules', 'Motors', 'Displays', 'Relays', 'Battery', 'Connectors'].map((name) => (
                            <Link
                                to={`/category/${name.toLowerCase().replace(/\s+/g, '-')}`}
                                key={name}
                                className="p-5 sm:p-6 bg-stage hover:bg-paper border-r border-b border-hairline flex items-center justify-between transition-colors"
                            >
                                <span className="font-display font-medium text-sm sm:text-base text-ink">{name}</span>
                                <ArrowRight size={14} className="text-ink-muted" />
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
};

export default CategoryGrid;

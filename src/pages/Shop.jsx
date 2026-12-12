import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Filter, X } from 'lucide-react';
import ProductCard from '../components/product/ProductCard';
import ProductCardSkeleton from '../components/product/ProductCardSkeleton';
import ProductFilter from '../components/shop/ProductFilter';
import client from '../api/client';
import SEO from '../components/common/SEO';
import { useCategories } from '../hooks/useCategories';
import { products as fallbackProducts } from '../data/mockData';

const categorySeoData = {
    'all': {
        title: 'Shop Electronic Components & Microcontrollers',
        description: 'Explore the full catalog of electronic parts, development boards, sensors, and robotics components at Tronix365.',
        faqs: [
            { q: "What is Tronix365?", a: "Tronix365 is an e-commerce platform offering electronic components, microcontroller boards, sensors, and DIY tools for electronics creators." },
            { q: "Do you ship across India?", a: "Yes, we ship to all major cities and states across India with fast courier services." }
        ]
    },
    'sensors': {
        title: 'Electronic Sensors - Ultrasonic, Temperature, IR Sensors',
        description: 'Shop high-quality ultrasonic, temperature, humidity, IR, and obstacle sensors for your microcontrollers. Best prices in India with fast delivery.',
        faqs: [
            { q: "What are sensors in electronics?", a: "Sensors are devices that detect changes in the physical environment (like temperature, distance, light, motion) and convert them into electrical signals that microcontrollers like Arduino can read." },
            { q: "Can I use these sensors with ESP32 or Raspberry Pi?", a: "Yes, most sensors are compatible with Arduino, ESP32, ESP8266, and Raspberry Pi operating at 3.3V or 5V." }
        ]
    },
    'development-boards': {
        title: 'Microcontroller & Development Boards - Arduino, Raspberry Pi',
        description: 'Get authentic Arduino Uno, Raspberry Pi, and other microcontroller development boards. Perfect for students, developers, and electronics hobbyists.',
        faqs: [
            { q: "What is the difference between Arduino and Raspberry Pi?", a: "Arduino is a microcontroller board designed for executing simple code and interacting with sensors directly. Raspberry Pi is a full single-board computer running an OS, suitable for heavy computations and IoT projects." },
            { q: "Do the boards come with usb cables?", a: "Most of our Arduino boards come with a compatible USB programming cable included." }
        ]
    },
    'modules': {
        title: 'Electronic Modules & IoT Boards - WiFi, Bluetooth, Relay',
        description: 'Buy high-performance ESP32 development boards, NodeMCU ESP8266, and WiFi modules for IoT and smart home projects at Tronix365.',
        faqs: [
            { q: "Does the ESP32 board support Bluetooth and WiFi?", a: "Yes, ESP32 has integrated Wi-Fi and Bluetooth capabilities, making it ideal for remote monitoring and IoT applications." },
            { q: "What is a relay module?", a: "A relay module is an electrically operated switch that allows microcontrollers to control high-voltage appliances like bulbs or fans safely." }
        ]
    },
    'motors': {
        title: 'Robotics Parts & Motors - Servos, Gear Motors, Steppers',
        description: 'Explore robotics components, SG90 servo motor, DC gear motor, and accessories. Build your next robotic arm or rover with Tronix365.',
        faqs: [
            { q: "What is an SG90 servo motor?", a: "The SG90 is a lightweight micro-servo motor that rotates 180 degrees, commonly used in small RC planes, robotics, and servo control projects." },
            { q: "Can I drive DC motors directly from Arduino?", a: "No, DC motors require more current than Arduino pins can provide. You should use a motor driver IC (like L293D) or transistor switch." }
        ]
    },
    'battery': {
        title: 'Li-Po & Lithium-Ion Rechargeable Batteries',
        description: 'High capacity, safe lithium polymer (Li-Po) and lithium-ion batteries. Lightweight power solutions for drones, RC planes, and portable devices.',
        faqs: [
            { q: "How do I safely charge Li-Po batteries?", a: "Always use a dedicated Li-Po balance charger and never leave batteries charging unattended. Keep them in a fireproof bag." }
        ]
    },
    'displays': {
        title: 'IoT Display Modules - OLED, LCD, I2C Displays',
        description: 'Discover essential electronics modules including OLED displays, I2C screens, and relay control boards. Easy interface with your smart projects.',
        faqs: [
            { q: "How do I interface an OLED display with Arduino?", a: "Most OLED modules use the I2C interface (SDA/SCL pins) and can be programmed using libraries like Adafruit SSD1306 in the Arduino IDE." }
        ]
    },
    'relays': {
        title: 'Relay Modules & Switch Controllers | Tronix365',
        description: 'Buy 1-channel, 2-channel, 4-channel, and 8-channel relay modules for Arduino, ESP32, and home automation IoT projects with fast shipping in India.',
        faqs: [
            { q: "What is a relay module used for?", a: "Relay modules allow low-voltage microcontrollers like Arduino to safely switch high-voltage AC/DC appliances on and off." }
        ]
    },
    'led': {
        title: 'LEDs, Displays & Optoelectronics | Tronix365',
        description: 'Shop RGB LEDs, LED matrices, indicator LEDs, and display drivers for electronic prototyping and hardware design at Tronix365.',
        faqs: []
    },
    'wheels': {
        title: 'Robotics Wheels, Chassis & Accessories | Tronix365',
        description: 'High traction robot wheels, omni-wheels, motor couplings, and robot chassis components for RC cars and robotics competitions.',
        faqs: []
    },
    'socket': {
        title: 'IC Sockets, Headers & Breadboard Connectors | Tronix365',
        description: 'DIP IC sockets, female headers, male pin headers, and prototyping socket hardware for custom PCB assembly.',
        faqs: []
    },
    'connector': {
        title: 'Electronic Connectors, JST & Terminal Blocks | Tronix365',
        description: 'Shop JST connectors, screw terminal blocks, DC power jacks, and wire connectors for secure electronic connections.',
        faqs: []
    },
    'keypad': {
        title: 'Membrane Keypads & Matrix Switch Modules | Tronix365',
        description: '4x4 matrix keypads, 3x4 membrane switches, and tactile push button modules for microcontroller user input.',
        faqs: []
    },
    'switches': {
        title: 'Tactile Switches, Toggle Switches & Push Buttons | Tronix365',
        description: 'Micro switches, tactile push buttons, slide switches, and rocker power switches for electronic circuit designs.',
        faqs: []
    },
    'cables': {
        title: 'Jumper Wires, Ribbon Cables & USB Cables | Tronix365',
        description: 'Male-to-male, male-to-female, female-to-female jumper wires, breadboard cables, and programming cables.',
        faqs: []
    },
    'miscellaneous': {
        title: 'Miscellaneous Electronic Components & Accessories',
        description: "Browse our curated miscellaneous range of electronic components, accessories, and add-ons that don't fit a single category — perfect for makers and tinkerers.",
        faqs: [
            { q: "What types of products are in Miscellaneous?", a: "Miscellaneous includes a wide range of electronic accessories, prototyping tools, breakout boards, and specialty components that span multiple categories." }
        ]
    },
    'other': {
        title: 'Other Products & Electronic Parts',
        description: 'Explore other electronic products and parts at Tronix365 — unique components not fitting standard categories, great for custom builds and research projects.',
        faqs: [
            { q: "What is in the Other category?", a: "The Other category covers unique or specialty products that fall outside our standard catalog — including limited editions, import items, and experimental components." }
        ]
    }
};

const Shop = () => {
    const { category } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const { categories: dbCategories } = useCategories();

    const activeSearchQuery = useMemo(() => {
        return new URLSearchParams(location.search).get('search') || '';
    }, [location.search]);

    const categoryNames = useMemo(() => {
        return dbCategories ? dbCategories.filter(c => c.is_active !== false).map(c => c.name) : [];
    }, [dbCategories]);

    const [products, setProducts] = useState([]);
    const [filteredProducts, setFilteredProducts] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState(() => {
        if (category) {
            return category.replace(/-/g, ' ');
        }
        return sessionStorage.getItem('shop_category') || 'All';
    });

    // Sync selected category if URL category parameter changes
    useEffect(() => {
        if (category) {
            const formattedCategory = category.replace(/-/g, ' ');
            const targetCategory = categoryNames.find(c =>
                c.toLowerCase().replace(/\s+/g, '-') === category.toLowerCase()
            );

            if (targetCategory) {
                setSelectedCategory(targetCategory);
            } else if (category.toLowerCase() === 'all') {
                setSelectedCategory('All');
            } else {
                setSelectedCategory(formattedCategory);
            }
        }
    }, [category]);

    const [priceRange, setPriceRange] = useState(() => {
        const storedPrice = sessionStorage.getItem('shop_priceRange');
        return storedPrice ? Number(storedPrice) : 10000;
    });
    const [sortBy, setSortBy] = useState(() => {
        return sessionStorage.getItem('shop_sortBy') || '';
    });
    const [showInStockOnly, setShowInStockOnly] = useState(() => {
        return sessionStorage.getItem('shop_showInStockOnly') === 'true';
    });

    // Save filters to sessionStorage when they change
    useEffect(() => {
        sessionStorage.setItem('shop_category', selectedCategory);
    }, [selectedCategory]);

    useEffect(() => {
        sessionStorage.setItem('shop_priceRange', priceRange.toString());
    }, [priceRange]);

    useEffect(() => {
        sessionStorage.setItem('shop_sortBy', sortBy);
    }, [sortBy]);

    useEffect(() => {
        sessionStorage.setItem('shop_showInStockOnly', showInStockOnly.toString());
    }, [showInStockOnly]);

    // Pagination State
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const LIMIT = 12;

    const [error, setError] = useState(null);
    const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

    // Debounce priceRange to prevent API spam while sliding
    const [debouncedPriceRange, setDebouncedPriceRange] = useState(priceRange);
    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedPriceRange(priceRange);
        }, 300);
        return () => clearTimeout(handler);
    }, [priceRange]);

    // Initial Load & Filter Change
    useEffect(() => {
        fetchProducts(1, true);
    }, [selectedCategory, debouncedPriceRange, sortBy, showInStockOnly, location.search]);

    const fetchProducts = async (pageToFetch, reset = false) => {
        if (reset) {
            setLoading(true);
            setPage(1);
            setHasMore(true);
        } else {
            setLoadingMore(true);
        }
        setError(null);

        try {
            const params = {
                skip: (pageToFetch - 1) * LIMIT,
                limit: LIMIT
            };

            // Add Filters
            const searchParams = new URLSearchParams(location.search);
            const searchQuery = searchParams.get('search');

            if (selectedCategory !== 'All') params.category = selectedCategory;
            if (debouncedPriceRange < 10000) params.max_price = debouncedPriceRange;
            if (sortBy) params.sort_by = sortBy;
            if (searchQuery) params.search = searchQuery;
            if (showInStockOnly) params.in_stock_only = true;

            const response = await client.get('/products', { params });
            let data = response.data;

            if (data.length < LIMIT) {
                setHasMore(false);
            }

            if (reset) {
                setProducts(data);
                setFilteredProducts(data); // Keeping filteredProducts for compatibility
            } else {
                setProducts(prev => [...prev, ...data]);
                setFilteredProducts(prev => [...prev, ...data]);
            }
        } catch (err) {
            console.error(err);
            // Graceful offline fallback using local catalog subset
            const searchParams = new URLSearchParams(location.search);
            const searchQuery = (searchParams.get('search') || '').toLowerCase();
            const offlineFiltered = fallbackProducts.filter((item) => {
                if (selectedCategory !== 'All' && (item.category || '').toLowerCase() !== selectedCategory.toLowerCase()) {
                    return false;
                }
                if (debouncedPriceRange < 10000 && Number(item.price) > debouncedPriceRange) {
                    return false;
                }
                if (showInStockOnly && (item.stock || 0) <= 0) {
                    return false;
                }
                if (searchQuery && !item.title.toLowerCase().includes(searchQuery)) {
                    return false;
                }
                return true;
            });
            if (sortBy === 'price_asc') {
                offlineFiltered.sort((a, b) => Number(a.price) - Number(b.price));
            } else if (sortBy === 'price_desc') {
                offlineFiltered.sort((a, b) => Number(b.price) - Number(a.price));
            } else if (sortBy === 'name_asc') {
                offlineFiltered.sort((a, b) => a.title.localeCompare(b.title));
            }
            setProducts(offlineFiltered);
            setFilteredProducts(offlineFiltered);
            setHasMore(false);
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    };

    const handleLoadMore = () => {
        const nextPage = page + 1;
        setPage(nextPage);
        fetchProducts(nextPage, false);
    };

    const categoryKey = category ? category.toLowerCase() : null;
    const activeSeo = (categoryKey && categorySeoData[categoryKey]) 
        ? categorySeoData[categoryKey] 
        : (categoryKey 
            ? {
                title: `${category.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase())} - Components & Modules | Tronix365`,
                description: `Shop genuine ${category.replace(/-/g, ' ')} components, sensors, and electronic development modules at Tronix365 with fast shipping in India.`
            }
            : categorySeoData['all']);

    const shopCanonicalUrl = categoryKey 
        ? `https://www.tronix365.in/e-commerse/category/${categoryKey}` 
        : 'https://www.tronix365.in/e-commerse/shop';

    const hasActiveFilters =
        selectedCategory !== 'All' ||
        priceRange < 10000 ||
        Boolean(sortBy) ||
        showInStockOnly ||
        Boolean(activeSearchQuery);

    return (
        <div className="min-h-screen pt-20 sm:pt-24 pb-16 px-4 sm:px-6 lg:px-8 bg-paper text-ink">
            <SEO
                title={activeSeo.title}
                description={activeSeo.description}
                url={shopCanonicalUrl}
            />
            {activeSeo.faqs && activeSeo.faqs.length > 0 && (
                <script type="application/ld+json">
                    {JSON.stringify({
                        "@context": "https://schema.org",
                        "@type": "FAQPage",
                        "mainEntity": activeSeo.faqs.map(faq => ({
                            "@type": "Question",
                            "name": faq.q,
                            "acceptedAnswer": {
                                "@type": "Answer",
                                "text": faq.a
                            }
                        }))
                    })}
                </script>
            )}
            <div className="max-w-7xl mx-auto">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between pb-6 mb-8 border-b border-hairline gap-4">
                    <div>
                        <h1 className="font-display font-bold text-2xl sm:text-3xl md:text-4xl tracking-[-0.025em] text-ink capitalize">
                            {activeSearchQuery
                                ? `Search: "${activeSearchQuery}"`
                                : selectedCategory !== 'All'
                                    ? selectedCategory
                                    : 'Shop Components'}
                        </h1>
                        <p className="text-sm text-ink-muted mt-1.5">
                            Browse verified electronic components, boards, sensors, and modules.
                        </p>
                    </div>

                    <div className="flex items-center gap-3">
                        {!loading && (
                            <span className="font-mono text-xs text-ink-muted bg-stage border border-hairline px-3 py-2 rounded-lg tabular-nums">
                                {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'}
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={() => setIsMobileFilterOpen(true)}
                            className="lg:hidden inline-flex items-center justify-center gap-2 min-h-[40px] bg-stage border border-hairline px-4 py-2 rounded-lg text-ink font-medium hover:border-ink/40 transition-colors text-sm cursor-pointer"
                        >
                            <Filter size={15} className="text-brand" />
                            <span>Filters</span>
                            {hasActiveFilters && (
                                <span className="w-2 h-2 rounded-full bg-brand" />
                            )}
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
                    {/* Desktop Sidebar */}
                    <div className="hidden lg:block lg:col-span-1">
                        <ProductFilter
                            categories={categoryNames}
                            selectedCategory={selectedCategory}
                            setSelectedCategory={setSelectedCategory}
                            priceRange={priceRange}
                            setPriceRange={setPriceRange}
                            sortBy={sortBy}
                            setSortBy={setSortBy}
                            showInStockOnly={showInStockOnly}
                            setShowInStockOnly={setShowInStockOnly}
                        />
                    </div>

                    {/* Main Content Area */}
                    <div className="lg:col-span-3">
                        {/* Active Filter Chips */}
                        {hasActiveFilters && (
                            <div className="mb-6 flex items-center gap-2 flex-wrap">
                                {activeSearchQuery && (
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-stage border border-hairline text-ink text-xs font-medium">
                                        <span>Search: "{activeSearchQuery}"</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const newParams = new URLSearchParams(location.search);
                                                newParams.delete('search');
                                                const searchStr = newParams.toString();
                                                navigate({ pathname: location.pathname, search: searchStr ? `?${searchStr}` : '' });
                                            }}
                                            className="text-ink-muted hover:text-ink transition-colors cursor-pointer"
                                            title="Clear search filter"
                                            aria-label="Clear search filter"
                                        >
                                            <X size={13} />
                                        </button>
                                    </span>
                                )}
                                {selectedCategory !== 'All' && (
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-stage border border-hairline text-ink text-xs font-medium capitalize">
                                        <span>{selectedCategory}</span>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedCategory('All')}
                                            className="text-ink-muted hover:text-ink cursor-pointer"
                                            aria-label="Clear category filter"
                                        >
                                            <X size={13} />
                                        </button>
                                    </span>
                                )}
                                {priceRange < 10000 && (
                                    <span className="font-mono inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-stage border border-hairline text-ink text-xs font-medium">
                                        <span>Max ₹{priceRange}</span>
                                        <button
                                            type="button"
                                            onClick={() => setPriceRange(10000)}
                                            className="text-ink-muted hover:text-ink cursor-pointer"
                                            aria-label="Clear max price filter"
                                        >
                                            <X size={13} />
                                        </button>
                                    </span>
                                )}
                                {showInStockOnly && (
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-stage border border-hairline text-ink text-xs font-medium">
                                        <span>In Stock Only</span>
                                        <button
                                            type="button"
                                            onClick={() => setShowInStockOnly(false)}
                                            className="text-ink-muted hover:text-ink cursor-pointer"
                                            aria-label="Clear in-stock filter"
                                        >
                                            <X size={13} />
                                        </button>
                                    </span>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedCategory('All');
                                        setPriceRange(10000);
                                        setSortBy('');
                                        setShowInStockOnly(false);
                                        if (activeSearchQuery) {
                                            navigate({ pathname: location.pathname, search: '' });
                                        }
                                    }}
                                    className="text-xs font-medium text-brand hover:underline ml-1 cursor-pointer"
                                >
                                    Clear all
                                </button>
                            </div>
                        )}

                        {/* Loading State on initial load */}
                        {loading && products.length === 0 ? (
                            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
                                {[...Array(LIMIT)].map((_, i) => (
                                    <ProductCardSkeleton key={i} />
                                ))}
                            </div>
                        ) : error ? (
                            <div className="text-center text-red-600 py-10">{error}</div>
                        ) : filteredProducts.length > 0 ? (
                            <div className={`transition-opacity duration-200 ${loading ? 'opacity-50 pointer-events-none' : 'opacity-100'}`}>
                                <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
                                    {filteredProducts.map((product) => (
                                        <ProductCard key={product.id} product={product} />
                                    ))}
                                </div>
                                {hasMore && (
                                    <div className="mt-10 flex justify-center">
                                        <button
                                            type="button"
                                            onClick={handleLoadMore}
                                            disabled={loadingMore}
                                            className="min-h-[44px] px-7 py-2.5 bg-stage border border-hairline rounded-lg text-ink text-sm font-medium hover:border-ink/40 transition-colors disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                                        >
                                            {loadingMore ? 'Loading...' : 'Load More'}
                                        </button>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="bg-stage border border-hairline rounded-xl flex flex-col items-center justify-center py-16 px-6 text-center">
                                <Filter size={36} className="mb-3 text-ink-muted" />
                                <h3 className="font-display text-lg font-semibold text-ink mb-1">No products found</h3>
                                <p className="text-sm text-ink-muted">Try adjusting your search or filter criteria.</p>
                                <button
                                    type="button"
                                    onClick={() => { setSelectedCategory('All'); setPriceRange(10000); setSortBy(''); setShowInStockOnly(false); }}
                                    className="mt-4 text-sm font-medium text-brand hover:underline cursor-pointer"
                                >
                                    Clear all filters
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* SEO FAQ Section */}
                {activeSeo.faqs && activeSeo.faqs.length > 0 && (
                    <div className="mt-16 bg-stage border border-hairline rounded-xl p-6 sm:p-8">
                        <h2 className="font-display text-xl sm:text-2xl font-semibold text-ink mb-6">
                            Frequently Asked Questions
                        </h2>
                        <div className="divide-y divide-hairline">
                            {activeSeo.faqs.map((faq, idx) => (
                                <div key={idx} className="py-4 first:pt-0 last:pb-0">
                                    <h3 className="font-display text-base font-semibold text-ink mb-1.5">
                                        {faq.q}
                                    </h3>
                                    <p className="text-ink-muted leading-relaxed text-sm">
                                        {faq.a}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Mobile Filter Drawer */}
                <AnimatePresence>
                    {isMobileFilterOpen && (
                        <>
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                onClick={() => setIsMobileFilterOpen(false)}
                                className="fixed inset-0 bg-black/50 z-50 lg:hidden"
                            />
                            <motion.div
                                initial={{ x: '100%' }}
                                animate={{ x: 0 }}
                                exit={{ x: '100%' }}
                                transition={{ type: "spring", damping: 28, stiffness: 260 }}
                                className="fixed inset-y-0 right-0 w-[88vw] sm:w-80 max-w-sm bg-paper border-l border-hairline z-50 lg:hidden p-5 sm:p-6 overflow-y-auto"
                            >
                                <div className="flex items-center justify-between mb-6">
                                    <h3 className="font-display font-semibold text-lg text-ink">Filters</h3>
                                    <button
                                        type="button"
                                        onClick={() => setIsMobileFilterOpen(false)}
                                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                                        aria-label="Close filters"
                                    >
                                        <X size={20} />
                                    </button>
                                </div>
                                <ProductFilter
                                    categories={categoryNames}
                                    selectedCategory={selectedCategory}
                                    setSelectedCategory={setSelectedCategory}
                                    priceRange={priceRange}
                                    setPriceRange={setPriceRange}
                                    sortBy={sortBy}
                                    setSortBy={setSortBy}
                                    showInStockOnly={showInStockOnly}
                                    setShowInStockOnly={setShowInStockOnly}
                                    isMobile={true}
                                />
                                <button
                                    type="button"
                                    onClick={() => setIsMobileFilterOpen(false)}
                                    className="w-full min-h-[44px] mt-6 bg-ink hover:bg-brand text-white font-medium text-sm py-3 rounded-lg transition-colors cursor-pointer"
                                >
                                    Show Results
                                </button>
                            </motion.div>
                        </>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
};

export default Shop;

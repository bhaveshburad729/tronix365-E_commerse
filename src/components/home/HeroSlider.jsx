import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Factory } from 'lucide-react';
import { Link } from 'react-router-dom';
import roboticsImg from '../../assets/robotics.webp';

const quickCategories = [
    { label: 'Development Boards', to: '/category/development-boards' },
    { label: 'Sensors & IoT', to: '/category/sensors' },
    { label: 'Modules', to: '/category/modules' },
    { label: 'Motors & Robotics', to: '/category/motors' },
];

const HeroSlider = () => {
    return (
        <section className="bg-obsidian text-white border-b border-hairline-dark pt-24 pb-16 md:pt-32 md:pb-24">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                    {/* Left: Editorial Value Proposition */}
                    <motion.div
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                        className="lg:col-span-7"
                    >
                        <h1 className="font-display font-bold text-[clamp(2.25rem,4.5vw,3.75rem)] leading-[1.06] tracking-[-0.03em] text-white max-w-2xl">
                            Precision hardware for builders, labs, and production.
                        </h1>

                        <p className="mt-6 text-base sm:text-lg text-slate-400 leading-relaxed max-w-xl">
                            Genuine microcontrollers, ESP32 &amp; IoT modules, calibrated sensors, and robotics components—stocked in Pune and dispatched across India.
                        </p>

                        <div className="mt-8 flex flex-wrap items-center gap-3.5">
                            <Link
                                to="/shop"
                                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold transition-colors"
                            >
                                <span>Shop Components</span>
                                <ArrowRight size={16} />
                            </Link>
                            <Link
                                to="/tower-orders"
                                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-3 rounded-lg bg-obsidian-elevated border border-hairline-dark hover:border-slate-500 text-slate-200 text-sm font-medium transition-colors"
                            >
                                <Factory size={16} className="text-amber-400" />
                                <span>Tower Orders (B2B)</span>
                            </Link>
                        </div>

                        {/* Direct Catalog Jump Links */}
                        <div className="mt-12 pt-6 border-t border-hairline-dark">
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
                                {quickCategories.map((item) => (
                                    <Link
                                        key={item.to}
                                        to={item.to}
                                        className="text-xs sm:text-sm font-medium text-slate-400 hover:text-white transition-colors"
                                    >
                                        {item.label}
                                    </Link>
                                ))}
                            </div>
                        </div>
                    </motion.div>

                    {/* Right: Hardware Stage */}
                    <motion.div
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                        className="lg:col-span-5"
                    >
                        <div className="rounded-xl bg-obsidian-elevated border border-hairline-dark overflow-hidden">
                            <div className="aspect-[4/3] w-full overflow-hidden bg-black">
                                <img
                                    src={roboticsImg}
                                    alt="Tronix365 Robotics and Microcontroller Hardware"
                                    width="800"
                                    height="600"
                                    loading="eager"
                                    fetchPriority="high"
                                    decoding="sync"
                                    className="w-full h-full object-cover"
                                />
                            </div>
                            <div className="px-5 py-4 border-t border-hairline-dark flex items-center justify-between gap-4">
                                <div>
                                    <p className="font-display text-sm font-semibold text-white">
                                        Ready-to-ship inventory
                                    </p>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        Arduino, Raspberry Pi, ESP32, Sensors &amp; Actuators
                                    </p>
                                </div>
                                <span className="font-mono text-xs text-emerald-400 shrink-0">
                                    IN STOCK
                                </span>
                            </div>
                        </div>
                    </motion.div>
                </div>
            </div>
        </section>
    );
};

export default HeroSlider;

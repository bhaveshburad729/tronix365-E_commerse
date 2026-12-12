import React, { useRef } from 'react';
import { motion, useScroll, useTransform, useSpring } from 'framer-motion';
import { Cpu, Layers, Gauge } from 'lucide-react';
import webmVideo from '../../assets/Tronix1_optimized.webm';
import mp4Video from '../../assets/Tronix1_optimized.mp4';
import previewImage from '../../assets/Tronix1_preview.webp';

const hardwareSpecs = [
    {
        icon: Cpu,
        code: 'MCU-S3',
        title: 'Dual-Core Architecture',
        desc: 'ESP32-S3 modules delivering Tensilica dual-core processing for connected edge devices.',
    },
    {
        icon: Layers,
        code: 'PCB-4L',
        title: 'Multi-Layer PCBs',
        desc: '4-layer board routing with dedicated ground planes to minimize analog signal interference.',
    },
    {
        icon: Gauge,
        code: 'PWR-10UA',
        title: 'Ultra-Low Power',
        desc: 'Deep-sleep draw down to 10 µA for battery-driven remote telemetry and IoT nodes.',
    },
];

const ThreeDShowcase = () => {
    const sectionRef = useRef(null);

    const { scrollYProgress } = useScroll({
        target: sectionRef,
        offset: ['start end', 'end start'],
    });

    const springConfig = { mass: 0.1, stiffness: 80, damping: 20 };
    const rawScale = useTransform(scrollYProgress, [0, 0.5, 1], [0.96, 1, 0.97]);
    const scale = useSpring(rawScale, springConfig);

    return (
        <section
            ref={sectionRef}
            className="py-16 md:py-24 bg-obsidian text-white border-b border-hairline-dark"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                {/* Header */}
                <div className="max-w-2xl mb-12">
                    <h2 className="font-display font-semibold text-2xl sm:text-4xl tracking-[-0.025em] text-white">
                        Hardware engineered to tolerance.
                    </h2>
                    <p className="mt-3 text-sm sm:text-base text-slate-400 leading-relaxed">
                        Inspect board layout, trace routing, and component density before you order.
                    </p>
                </div>

                {/* Layout: 8-col 3D Video Stage + 4-col Spec Stack */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                    <div className="lg:col-span-8">
                        <motion.div
                            style={{ scale }}
                            className="rounded-xl border border-hairline-dark bg-obsidian-elevated p-2 sm:p-3 h-full flex items-center"
                        >
                            <div className="relative aspect-[16/9] w-full rounded-lg overflow-hidden bg-black">
                                <video
                                    autoPlay
                                    loop
                                    muted
                                    playsInline
                                    poster={previewImage}
                                    className="w-full h-full object-cover"
                                >
                                    <source src={webmVideo} type="video/webm" />
                                    <source src={mp4Video} type="video/mp4" />
                                </video>
                            </div>
                        </motion.div>
                    </div>

                    <div className="lg:col-span-4 flex flex-col justify-between gap-4">
                        {hardwareSpecs.map((spec) => {
                            const Icon = spec.icon;
                            return (
                                <div
                                    key={spec.code}
                                    className="p-5 rounded-xl bg-obsidian-elevated border border-hairline-dark flex items-start gap-4 flex-1"
                                >
                                    <div className="w-10 h-10 rounded-lg bg-obsidian border border-hairline-dark flex items-center justify-center text-slate-300 shrink-0">
                                        <Icon size={18} />
                                    </div>
                                    <div>
                                        <span className="font-mono text-[11px] text-slate-500 uppercase tracking-wider">
                                            {spec.code}
                                        </span>
                                        <h3 className="font-display font-semibold text-base text-white mt-0.5">
                                            {spec.title}
                                        </h3>
                                        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed mt-1.5">
                                            {spec.desc}
                                        </p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
};

export default ThreeDShowcase;

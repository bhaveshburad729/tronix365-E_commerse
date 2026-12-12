import React, { Suspense } from 'react';
import HeroSlider from '../components/home/HeroSlider';
import CategoryGrid from '../components/home/CategoryGrid';
import FeaturedProducts from '../components/home/FeaturedProducts';
import CustomerReviews from '../components/home/CustomerReviews';
import GalleryShowcase from '../components/home/GalleryShowcase';
import { AboutSection, ContactSection } from '../components/home/InfoSections';
import SEO from '../components/common/SEO';

const ThreeDShowcase = React.lazy(() => import('../components/home/ThreeDShowcase'));

const Home = () => {
    return (
        <div className="min-h-screen bg-paper text-ink">
            <SEO
                title="Buy Electronic Components Online India | Arduino, ESP32, Sensors, IoT Modules"
                description="Tronix365 - India's trusted online electronics store. Shop genuine Arduino boards, ESP32 modules, sensors, motors, robotics kits at lowest prices with fast delivery across India."
                keywords="buy electronic components India, Arduino Uno price India, ESP32 module online, electronic sensors store, robotics kits India, IoT modules, development boards, microcontrollers, online electronics shop India"
            />

            {/* 1. Obsidian Hardware Hero */}
            <HeroSlider />

            {/* 2. Browse by Component (Light Stage) */}
            <CategoryGrid />

            {/* 3. Featured Hardware Grid (Light Lab Paper) */}
            <FeaturedProducts />

            {/* 4. 3D Hardware Inspection (Obsidian Showcase) */}
            <Suspense fallback={<div className="h-64 bg-obsidian border-b border-hairline-dark" />}>
                <ThreeDShowcase />
            </Suspense>

            {/* 5. Community Builds & Verified Reviews */}
            <GalleryShowcase />
            <CustomerReviews />

            {/* 6. Brand Story & Engineering Contact */}
            <AboutSection />
            <ContactSection />
        </div>
    );
};

export default Home;

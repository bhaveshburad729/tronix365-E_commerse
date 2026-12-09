import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Camera, Layers, Package } from 'lucide-react';
import client from '../../api/client';
import { FALLBACK_GALLERY_IMAGE, getGalleryImageUrl } from '../../utils/imageUtils';

const DISPLAY_FONT = "'Space Grotesk', 'Inter', system-ui, sans-serif";
const BODY_FONT = "'DM Sans', 'Inter', system-ui, -apple-system, sans-serif";
const MONO_FONT = "'Space Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

const getShowcaseTileSpan = (index, count) => {
    if (count === 1) {
        return 'col-span-2 row-span-2 sm:col-span-6 sm:row-span-3 lg:col-span-12 lg:row-span-4';
    }
    if (count === 2) {
        return 'col-span-2 row-span-2 sm:col-span-3 sm:row-span-3 lg:col-span-6 lg:row-span-4';
    }
    if (count === 3) {
        return index === 0
            ? 'col-span-2 row-span-2 sm:col-span-6 sm:row-span-2 lg:col-span-7 lg:row-span-4'
            : 'col-span-1 row-span-1 sm:col-span-3 sm:row-span-2 lg:col-span-5 lg:row-span-2';
    }
    if (count === 4) {
        if (index === 0) return 'col-span-2 row-span-2 sm:col-span-4 sm:row-span-2 lg:col-span-6 lg:row-span-4';
        if (index === 1) return 'col-span-1 row-span-1 sm:col-span-2 sm:row-span-2 lg:col-span-6 lg:row-span-2';
        if (index === 2) return 'col-span-1 row-span-1 sm:col-span-3 sm:row-span-2 lg:col-span-3 lg:row-span-2';
        return 'col-span-2 row-span-1 sm:col-span-3 sm:row-span-2 lg:col-span-3 lg:row-span-2';
    }
    if (count === 5) {
        return index === 0
            ? 'col-span-2 row-span-2 sm:col-span-4 sm:row-span-2 lg:col-span-6 lg:row-span-4'
            : 'col-span-1 row-span-1 sm:col-span-2 sm:row-span-2 lg:col-span-3 lg:row-span-2';
    }
    const sixTileSpans = [
        'col-span-2 row-span-2 sm:col-span-4 sm:row-span-2 lg:col-span-6 lg:row-span-3',
        'col-span-1 row-span-1 sm:col-span-2 sm:row-span-2 lg:col-span-3 lg:row-span-2',
        'col-span-1 row-span-1 sm:col-span-3 sm:row-span-2 lg:col-span-3 lg:row-span-2',
        'col-span-1 row-span-1 sm:col-span-3 sm:row-span-2 lg:col-span-6 lg:row-span-3',
        'col-span-1 row-span-1 sm:col-span-2 sm:row-span-2 lg:col-span-3 lg:row-span-2',
        'col-span-2 row-span-2 sm:col-span-4 sm:row-span-2 lg:col-span-3 lg:row-span-2',
    ];
    return sixTileSpans[index] || 'col-span-1 row-span-1 sm:col-span-3 sm:row-span-2 lg:col-span-4 lg:row-span-2';
};

const getPhotoFramingStyle = (photo) => {
    const zoom = Math.max(1, Math.min(3, Number(photo?.zoom) || 1));
    const posX = photo?.position_x ?? 50;
    const posY = photo?.position_y ?? 50;
    const panX = ((50 - posX) * (zoom - 1)).toFixed(2);
    const panY = ((50 - posY) * (zoom - 1)).toFixed(2);
    return {
        objectPosition: `${posX}% ${posY}%`,
        transform: `translate(${panX}%, ${panY}%) scale(${zoom})`,
    };
};

const GalleryShowcase = () => {
    const [session, setSession] = useState(null);
    const [sessionsCount, setSessionsCount] = useState(0);

    useEffect(() => {
        let alive = true;
        client.get('/gallery')
            .then(({ data }) => {
                if (!alive) return;
                setSession(data?.session || null);
                setSessionsCount(Array.isArray(data?.sessions) ? data.sessions.length : 0);
            })
            .catch(() => {
                if (alive) setSession(null);
            });
        return () => {
            alive = false;
        };
    }, []);

    const photos = Array.isArray(session?.photos)
        ? session.photos.filter((photo) => photo && photo.url)
        : [];

    if (!session || photos.length === 0) {
        return null;
    }

    const previewPhotos = photos.slice(0, 6);
    const sessionParam = encodeURIComponent(session.slug || String(session.id || 1));
    const remainingCount = Math.max(0, photos.length - previewPhotos.length);

    return (
        <section
            aria-labelledby="home-gallery-showcase-heading"
            className="relative overflow-hidden py-16 md:py-24 border-y border-violet-400/20"
            style={{
                fontFamily: BODY_FONT,
                background:
                    'radial-gradient(ellipse 68% 46% at 22% 8%, rgba(139, 92, 246, 0.16), transparent 60%), radial-gradient(ellipse 52% 40% at 86% 18%, rgba(6, 182, 212, 0.1), transparent 58%), linear-gradient(180deg, #060710 0%, #0f172a 100%)',
            }}
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-9">
                    <div className="max-w-2xl">
                        <div
                            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-violet-400/30 bg-[#111629]/90 text-[#22d3ee] text-[11px] font-bold uppercase tracking-[0.16em] mb-4 backdrop-blur-md"
                            style={{ fontFamily: MONO_FONT }}
                        >
                            <Camera size={14} className="text-[#22d3ee] shrink-0" aria-hidden="true" />
                            <span>{session.category || 'Community'} · Hardware Exhibition</span>
                        </div>

                        <h2
                            id="home-gallery-showcase-heading"
                            className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#f8fafc] leading-[1.08]"
                            style={{ fontFamily: DISPLAY_FONT }}
                        >
                            {session.title || 'Community Builds & Hardware Gallery'}
                        </h2>

                        <p className="mt-3 text-sm sm:text-base text-[#cbd5e1] leading-relaxed max-w-xl">
                            {session.subtitle || 'Custom electronics prototypes, robotics rigs, and IoT hardware crafted by makers across the Tronix365 community.'}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <div
                            className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-violet-400/25 bg-[#111629]/90 text-xs font-bold text-[#cbd5e1]"
                            style={{ fontFamily: MONO_FONT }}
                        >
                            <Layers size={14} className="text-[#a78bfa]" aria-hidden="true" />
                            <span>
                                <strong className="text-[#f8fafc]">{String(photos.length).padStart(2, '0')}</strong> FRAMES
                                {sessionsCount > 1 ? ` · ${sessionsCount} ALBUMS` : ''}
                            </span>
                        </div>

                        <Link
                            to="/gallery"
                            className="inline-flex items-center justify-center gap-2.5 min-h-[44px] px-6 py-2.5 rounded-full bg-gradient-to-r from-[#8b5cf6] to-[#06b6d4] hover:from-[#7c3aed] hover:to-[#0891b2] text-[#020617] font-bold text-sm tracking-wide shadow-[0_10px_28px_rgba(139,92,246,0.34)] transition-all duration-200 hover:-translate-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22d3ee] focus-visible:ring-offset-2 focus-visible:ring-offset-[#060710] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                        >
                            <span>Explore Full Gallery</span>
                            <ArrowRight size={17} aria-hidden="true" />
                        </Link>
                    </div>
                </div>

                <div className="rounded-2xl border border-violet-400/25 bg-[#111629]/85 backdrop-blur-md p-3 sm:p-4 lg:p-5 shadow-[0_24px_70px_rgba(2,6,23,0.65)]">
                    <div className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-12 auto-rows-[130px] sm:auto-rows-[96px] lg:auto-rows-[92px] grid-flow-dense gap-2.5 sm:gap-3 lg:gap-3.5">
                        {previewPhotos.map((photo, index) => {
                            const frameNumber = String(index + 1).padStart(2, '0');
                            const photoId = photo.id || `frame-${index + 1}`;
                            const tileHref = `/gallery?session=${sessionParam}&photo=${encodeURIComponent(photoId)}`;
                            const imgSrc = getGalleryImageUrl(photo.url, { width: 600 }) || FALLBACK_GALLERY_IMAGE;
                            const isContain = photo.fit === 'contain';
                            const linkedCount = Array.isArray(photo.products)
                                ? photo.products.length
                                : (Array.isArray(photo.product_ids) ? photo.product_ids.length : 0);
                            const altText = photo.caption || `${session.title || 'Tronix365 gallery'} — build ${frameNumber}`;

                            return (
                                <Link
                                    key={`${photoId}-${index}`}
                                    to={tileHref}
                                    aria-label={`View gallery photo ${frameNumber}${photo.caption ? `: ${photo.caption}` : ''}`}
                                    className={`${getShowcaseTileSpan(index, previewPhotos.length)} group relative min-w-0 min-h-0 overflow-hidden rounded-xl border border-violet-400/25 bg-[#020617] cursor-pointer transition-all duration-200 hover:border-[#22d3ee]/70 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(2,6,23,0.6),0_0_24px_rgba(139,92,246,0.24)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22d3ee] focus-visible:ring-offset-2 focus-visible:ring-offset-[#060710] motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
                                >
                                    <div
                                        className="w-full h-full overflow-hidden"
                                        style={{
                                            background: isContain
                                                ? 'radial-gradient(circle at center, #161c33, #0b0f1d)'
                                                : '#020617',
                                        }}
                                    >
                                        <img
                                            src={imgSrc}
                                            alt={altText}
                                            loading="lazy"
                                            decoding="async"
                                            onError={(event) => {
                                                event.currentTarget.onerror = null;
                                                event.currentTarget.src = FALLBACK_GALLERY_IMAGE;
                                            }}
                                            className={`w-full h-full ${isContain ? 'object-contain' : 'object-cover'} transition-transform duration-300 motion-reduce:transition-none`}
                                            style={getPhotoFramingStyle(photo)}
                                        />
                                    </div>

                                    {(photo.tag || linkedCount > 0) && (
                                        <div
                                            className="absolute top-2.5 left-2.5 right-12 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none"
                                            style={{ fontFamily: MONO_FONT }}
                                        >
                                            {photo.tag && (
                                                <span className="px-2 py-0.5 rounded-md border border-violet-400/35 bg-[#020617]/85 backdrop-blur-sm text-[10px] font-bold tracking-wider text-[#e9d5ff]">
                                                    {photo.tag}
                                                </span>
                                            )}
                                            {linkedCount > 0 && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-cyan-400/40 bg-[#020617]/85 backdrop-blur-sm text-[10px] font-bold text-[#cffafe]">
                                                    <Package size={10} aria-hidden="true" />
                                                    {linkedCount} {linkedCount === 1 ? 'part' : 'parts'}
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    <span
                                        className="absolute top-2.5 right-2.5 z-10 px-2 py-0.5 rounded-md border border-violet-400/35 bg-[#020617]/80 backdrop-blur-sm text-[10px] font-bold tracking-wider text-[#f8fafc] pointer-events-none"
                                        style={{ fontFamily: MONO_FONT }}
                                    >
                                        {frameNumber}
                                    </span>

                                    <div className="absolute inset-x-0 bottom-0 z-10 px-3 pt-8 pb-2.5 bg-gradient-to-t from-[#020617]/95 via-[#020617]/70 to-transparent pointer-events-none transition-opacity duration-200 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100 motion-reduce:transition-none">
                                        <p className="text-xs sm:text-sm font-semibold text-[#f8fafc] truncate">
                                            {photo.caption || `Community Build ${frameNumber}`}
                                        </p>
                                        {photo.maker_name && (
                                            <p
                                                className="text-[11px] font-bold text-[#22d3ee] truncate mt-0.5"
                                                style={{ fontFamily: MONO_FONT }}
                                            >
                                                by {photo.maker_name}
                                            </p>
                                        )}
                                    </div>
                                </Link>
                            );
                        })}
                    </div>

                    <div
                        className="mt-4 pt-3.5 border-t border-violet-400/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#94a3b8]"
                        style={{ fontFamily: MONO_FONT }}
                    >
                        <span>
                            {remainingCount > 0
                                ? `+${remainingCount} more ${remainingCount === 1 ? 'build' : 'builds'} in this exhibition`
                                : 'Curated community prototypes & hardware builds'}
                        </span>
                        <Link
                            to="/gallery"
                            className="inline-flex items-center gap-1.5 text-[#22d3ee] hover:text-[#f8fafc] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22d3ee] rounded"
                        >
                            <span>Open interactive viewer</span>
                            <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                    </div>
                </div>
            </div>
        </section>
    );
};

export default GalleryShowcase;

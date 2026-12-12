import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Layers, Package } from 'lucide-react';
import client from '../../api/client';
import { FALLBACK_GALLERY_IMAGE, getGalleryImageUrl } from '../../utils/imageUtils';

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
            className="py-16 md:py-24 bg-paper text-ink border-b border-hairline"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
                    <div className="max-w-2xl">
                        <h2
                            id="home-gallery-showcase-heading"
                            className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-[-0.025em] text-ink leading-tight"
                        >
                            {session.title || 'Community Builds & Hardware Gallery'}
                        </h2>

                        <p className="mt-2.5 text-sm sm:text-base text-ink-muted leading-relaxed max-w-xl">
                            {session.subtitle || 'Custom electronics prototypes, robotics rigs, and IoT hardware crafted by makers across the Tronix365 community.'}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <div className="font-mono inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-hairline bg-stage text-xs text-ink-muted">
                            <Layers size={14} className="text-ink" aria-hidden="true" />
                            <span>
                                <strong className="text-ink">{String(photos.length).padStart(2, '0')}</strong> FRAMES
                                {sessionsCount > 1 ? ` · ${sessionsCount} ALBUMS` : ''}
                            </span>
                        </div>

                        <Link
                            to="/gallery"
                            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-ink hover:bg-brand text-white font-medium text-sm transition-colors"
                        >
                            <span>Explore Gallery</span>
                            <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                    </div>
                </div>

                <div className="rounded-xl border border-hairline bg-stage p-3 sm:p-4">
                    <div className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-12 auto-rows-[130px] sm:auto-rows-[96px] lg:auto-rows-[92px] grid-flow-dense gap-2.5 sm:gap-3">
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
                                    className={`${getShowcaseTileSpan(index, previewPhotos.length)} group relative min-w-0 min-h-0 overflow-hidden rounded-lg border border-hairline bg-obsidian cursor-pointer transition-colors hover:border-ink/40`}
                                >
                                    <div className="w-full h-full overflow-hidden bg-obsidian">
                                        <img
                                            src={imgSrc}
                                            alt={altText}
                                            loading="lazy"
                                            decoding="async"
                                            onError={(event) => {
                                                event.currentTarget.onerror = null;
                                                event.currentTarget.src = FALLBACK_GALLERY_IMAGE;
                                            }}
                                            className={`w-full h-full ${isContain ? 'object-contain' : 'object-cover'} transition-transform duration-300 group-hover:scale-[1.02]`}
                                            style={getPhotoFramingStyle(photo)}
                                        />
                                    </div>

                                    {(photo.tag || linkedCount > 0) && (
                                        <div className="font-mono absolute top-2.5 left-2.5 right-12 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none">
                                            {photo.tag && (
                                                <span className="px-2 py-0.5 rounded bg-obsidian/90 border border-hairline-dark text-[10px] font-bold tracking-wider text-slate-200">
                                                    {photo.tag}
                                                </span>
                                            )}
                                            {linkedCount > 0 && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-obsidian/90 border border-hairline-dark text-[10px] font-bold text-slate-200">
                                                    <Package size={10} aria-hidden="true" />
                                                    {linkedCount} {linkedCount === 1 ? 'part' : 'parts'}
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    <span className="font-mono absolute top-2.5 right-2.5 z-10 px-2 py-0.5 rounded bg-obsidian/90 border border-hairline-dark text-[10px] font-bold tracking-wider text-white pointer-events-none">
                                        {frameNumber}
                                    </span>

                                    <div className="absolute inset-x-0 bottom-0 z-10 px-3 pt-8 pb-2.5 bg-gradient-to-t from-black/85 via-black/50 to-transparent pointer-events-none transition-opacity duration-200 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100">
                                        <p className="text-xs sm:text-sm font-semibold text-white truncate">
                                            {photo.caption || `Community Build ${frameNumber}`}
                                        </p>
                                        {photo.maker_name && (
                                            <p className="font-mono text-[11px] text-slate-300 truncate mt-0.5">
                                                by {photo.maker_name}
                                            </p>
                                        )}
                                    </div>
                                </Link>
                            );
                        })}
                    </div>

                    <div className="font-mono mt-4 pt-3.5 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-ink-muted">
                        <span>
                            {remainingCount > 0
                                ? `+${remainingCount} more ${remainingCount === 1 ? 'build' : 'builds'} in this exhibition`
                                : 'Curated community prototypes & hardware builds'}
                        </span>
                        <Link
                            to="/gallery"
                            className="inline-flex items-center gap-1.5 text-ink hover:text-brand font-bold transition-colors"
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

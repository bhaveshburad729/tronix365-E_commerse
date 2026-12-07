import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Camera, ChevronLeft, ChevronRight, X } from 'lucide-react';
import client from '../api/client';
import { getImageUrl } from '../utils/imageUtils';
import SEO from '../components/common/SEO';
import './Gallery.css';

const Gallery = () => {
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeIndex, setActiveIndex] = useState(null);

    useEffect(() => {
        let alive = true;
        client.get('/gallery')
            .then(({ data }) => { if (alive) setSession(data?.session || null); })
            .catch((error) => console.error('Could not load the gallery:', error))
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
    }, []);

    const photos = session?.photos || [];
    const activePhoto = activeIndex === null ? null : photos[activeIndex];

    useEffect(() => {
        if (activeIndex === null) return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') setActiveIndex(null);
            if (event.key === 'ArrowRight') setActiveIndex((index) => (index + 1) % photos.length);
            if (event.key === 'ArrowLeft') setActiveIndex((index) => (index - 1 + photos.length) % photos.length);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [activeIndex, photos.length]);

    return (
        <div className="gallery-page">
            <SEO
                title="Gallery | Moments Worth Keeping"
                description="A little collection of the people, projects and moments that make Tronix365 a community."
                keywords="Tronix365 gallery, community, events, photos"
            />
            <main className="gallery-shell">
                <div className="gallery-topline">
                    <span><Camera size={15} /> TRONIX365 COMMUNITY</span>
                    <span className="gallery-edition">A COLLECTION OF MOMENTS</span>
                </div>

                {loading ? (
                    <div className="gallery-loading" aria-label="Loading gallery"><span /></div>
                ) : session ? (
                    <>
                        <header className="gallery-heading">
                            <div>
                                <p className="gallery-eyebrow">THE PEOPLE. THE PROJECTS. THE LITTLE THINGS.</p>
                                <h1>{session.title}</h1>
                                {session.subtitle && <p className="gallery-subtitle">{session.subtitle}</p>}
                            </div>
                            <div className="gallery-count"><strong>{photos.length.toString().padStart(2, '0')}</strong><span>moments<br />collected</span></div>
                        </header>

                        <section className="gallery-board" aria-label={`${session.title} photo gallery`}>
                            <div className="gallery-grid">
                                {photos.map((photo, index) => (
                                    <button
                                        key={`${photo.url}-${index}`}
                                        className={`gallery-tile gallery-tile--${photo.size || 'medium'}`}
                                        onClick={() => setActiveIndex(index)}
                                        type="button"
                                        aria-label={`Open photo ${index + 1}${photo.caption ? `: ${photo.caption}` : ''}`}
                                    >
                                        <img
                                            className={`gallery-photo--${photo.fit || 'contain'}`}
                                            src={getImageUrl(photo.url)}
                                            alt={photo.caption || `Gallery moment ${index + 1}`}
                                            loading={index < 6 ? 'eager' : 'lazy'}
                                            style={{ objectPosition: `${photo.position_x ?? 50}% ${photo.position_y ?? 50}%`, transform: `scale(${photo.zoom || 1})` }}
                                        />
                                        <span className="gallery-tile-caption">{photo.caption || `Moment ${String(index + 1).padStart(2, '0')}`}</span>
                                        <span className="gallery-tile-number">{String(index + 1).padStart(2, '0')}</span>
                                    </button>
                                ))}
                            </div>
                            <div className="gallery-board-footer">
                                <span>Collected with care</span>
                                <span className="gallery-doodle">✳</span>
                                <span>Made for remembering</span>
                            </div>
                        </section>
                    </>
                ) : (
                    <section className="gallery-empty">
                        <div className="gallery-empty-mark"><Camera size={28} strokeWidth={1.5} /></div>
                        <p className="gallery-eyebrow">A NEW COLLECTION IS TAKING SHAPE</p>
                        <h1>Good moments<br />are worth keeping.</h1>
                        <p>The gallery is being put together. Come back soon to see all 18 photos.</p>
                        <div className="gallery-empty-count"><span>18</span> frames waiting for their story</div>
                    </section>
                )}

                <footer className="gallery-page-footer">
                    <span>TRONIX365 <i>·</i> LITTLE MOMENTS, BIG MEMORIES</span>
                    <span className="gallery-footer-arrows"><ArrowDownLeft size={18} /><ArrowUpRight size={18} /></span>
                </footer>
            </main>

            {activePhoto && (
                    <div className="gallery-lightbox" role="dialog" aria-modal="true" aria-label="Photo viewer" onClick={() => setActiveIndex(null)}>
                        <button className="gallery-lightbox-close" onClick={() => setActiveIndex(null)} aria-label="Close photo viewer"><X size={22} /></button>
                        <button className="gallery-lightbox-arrow gallery-lightbox-prev" onClick={(event) => { event.stopPropagation(); setActiveIndex((activeIndex - 1 + photos.length) % photos.length); }} aria-label="Previous photo"><ChevronLeft size={27} /></button>
                        <figure key={activeIndex} onClick={(event) => event.stopPropagation()}>
                            <img src={getImageUrl(activePhoto.url)} alt={activePhoto.caption || `Gallery moment ${activeIndex + 1}`} />
                            <figcaption><span>{activePhoto.caption || `Moment ${String(activeIndex + 1).padStart(2, '0')}`}</span><span>{String(activeIndex + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}</span></figcaption>
                        </figure>
                        <button className="gallery-lightbox-arrow gallery-lightbox-next" onClick={(event) => { event.stopPropagation(); setActiveIndex((activeIndex + 1) % photos.length); }} aria-label="Next photo"><ChevronRight size={27} /></button>
                    </div>
                )}
        </div>
    );
};

export default Gallery;

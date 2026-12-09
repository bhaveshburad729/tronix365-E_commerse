import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
    ArrowDownLeft,
    ArrowUpRight,
    Camera,
    Check,
    ChevronLeft,
    ChevronRight,
    Cpu,
    ImagePlus,
    LoaderCircle,
    Plus,
    Search,
    Share2,
    UploadCloud,
    X,
} from 'lucide-react';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import { FALLBACK_GALLERY_IMAGE, getGalleryImageUrl } from '../utils/imageUtils';
import { formatPrice } from '../utils/priceUtils';
import { slugify } from '../utils/slugify';
import SEO from '../components/common/SEO';
import './Gallery.css';

const SKELETON_SIZES = ['large', 'medium', 'small', 'medium', 'large', 'small', 'medium', 'small', 'medium'];
const SUBMISSION_TAGS = ['Community', 'Robotics', 'IoT', 'PCB', 'Workshop', 'Automation'];
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif)$/i;
const MAX_SUBMIT_FILE_BYTES = 5 * 1024 * 1024;
const MAX_LINKED_PRODUCTS = 6;

const isValidImageFile = (file) => {
    if (!file) return false;
    const typeValid = file.type ? ALLOWED_IMAGE_TYPES.has(file.type) : ALLOWED_IMAGE_EXT_RE.test(file.name || '');
    return typeValid && file.size <= MAX_SUBMIT_FILE_BYTES;
};

const normalizePhotos = (rawPhotos) =>
    (Array.isArray(rawPhotos) ? rawPhotos : []).map((photo, index) => ({
        ...photo,
        id: photo?.id || `frame-${index + 1}`,
        products: Array.isArray(photo?.products) ? photo.products : [],
    }));

const getPhotoFramingStyle = (photo) => {
    const zoom = Math.max(1, Math.min(3, Number(photo?.zoom) || 1));
    const posX = Math.max(0, Math.min(100, Number(photo?.position_x ?? 50)));
    const posY = Math.max(0, Math.min(100, Number(photo?.position_y ?? 50)));
    const tx = Math.round((50 - posX) * (zoom - 1) * 100) / 100;
    const ty = Math.round((50 - posY) * (zoom - 1) * 100) / 100;
    return {
        objectPosition: `${posX}% ${posY}%`,
        transform: `translate(${tx}%, ${ty}%) scale(${zoom})`,
    };
};

const getApiErrorMessage = (error, fallback) => {
    const detail = error?.response?.data?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length > 0) {
        const first = detail[0];
        if (typeof first === 'string') return first;
        if (first?.msg) return first.msg;
    }
    return error?.message || fallback;
};

const CommunitySubmitModal = ({ onClose, sessions, activeSessionId, defaultMakerName }) => {
    const fileInputRef = useRef(null);
    const [selectedFile, setSelectedFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState('');
    const [uploadedUrl, setUploadedUrl] = useState('');
    const [isDragActive, setIsDragActive] = useState(false);

    const [caption, setCaption] = useState('');
    const [makerName, setMakerName] = useState(defaultMakerName || '');
    const [tag, setTag] = useState('Community');
    const [projectNote, setProjectNote] = useState('');
    const [targetSessionId, setTargetSessionId] = useState(activeSessionId || sessions[0]?.id || 1);

    const [productQuery, setProductQuery] = useState('');
    const [productResults, setProductResults] = useState([]);
    const [searchingProducts, setSearchingProducts] = useState(false);
    const [selectedProducts, setSelectedProducts] = useState([]);

    const [submitting, setSubmitting] = useState(false);
    const [submitStage, setSubmitStage] = useState('');

    useEffect(() => {
        return () => {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        };
    }, [previewUrl]);

    useEffect(() => {
        const onKeyDown = (event) => {
            if (event.key === 'Escape' && !submitting) onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [submitting, onClose]);

    useEffect(() => {
        const trimmed = productQuery.trim();
        if (trimmed.length < 2) return undefined;

        let cancelled = false;
        const timer = setTimeout(() => {
            client
                .get('/products/search', { params: { q: trimmed } })
                .then(({ data }) => {
                    if (cancelled) return;
                    const items = Array.isArray(data) ? data : data?.products || [];
                    setProductResults(items);
                })
                .catch(() => {
                    if (!cancelled) setProductResults([]);
                })
                .finally(() => {
                    if (!cancelled) setSearchingProducts(false);
                });
        }, 280);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [productQuery]);

    const handleProductQueryChange = (event) => {
        const value = event.target.value;
        setProductQuery(value);
        if (value.trim().length < 2) {
            setProductResults([]);
            setSearchingProducts(false);
        } else {
            setSearchingProducts(true);
        }
    };

    const applySelectedFile = (file) => {
        if (!file) return;
        if (!isValidImageFile(file)) {
            toast.error('Please select a JPG, PNG, WEBP, or GIF image under 5 MB.');
            return;
        }
        setSelectedFile(file);
        setUploadedUrl('');
        setPreviewUrl(URL.createObjectURL(file));
    };

    const handleFileChange = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        applySelectedFile(file);
    };

    const handleDrop = (event) => {
        event.preventDefault();
        setIsDragActive(false);
        const file = event.dataTransfer.files?.[0];
        applySelectedFile(file);
    };

    const toggleProduct = (product) => {
        setSelectedProducts((current) => {
            const exists = current.some((item) => item.id === product.id);
            if (exists) return current.filter((item) => item.id !== product.id);
            if (current.length >= MAX_LINKED_PRODUCTS) {
                toast.error(`You can tag up to ${MAX_LINKED_PRODUCTS} Tronix365 parts.`);
                return current;
            }
            return [...current, product];
        });
    };

    const resetAndClose = () => {
        if (submitting) return;
        onClose();
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!selectedFile && !uploadedUrl) {
            toast.error('Choose a build photo to upload.');
            return;
        }
        if (!caption.trim()) {
            toast.error('Add a short caption describing your build.');
            return;
        }

        setSubmitting(true);
        try {
            let finalUrl = uploadedUrl;
            if (!finalUrl) {
                setSubmitStage('Uploading photo…');
                const body = new FormData();
                body.append('file', selectedFile);
                const uploadRes = await client.post('/gallery/submit-upload', body, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                });
                if (!uploadRes.data?.url) {
                    throw new Error('Upload succeeded without an image URL.');
                }
                finalUrl = uploadRes.data.url;
                setUploadedUrl(finalUrl);
            }

            setSubmitStage('Queueing for review…');
            await client.post('/gallery/submit', {
                url: finalUrl,
                caption: caption.trim(),
                maker_name: makerName.trim() || undefined,
                tag: tag || 'Community',
                project_note: projectNote.trim(),
                product_ids: selectedProducts.map((item) => item.id),
                session_id: Number(targetSessionId) || 1,
            });

            toast.success('Build submitted! It is queued for admin review.');
            onClose();
        } catch (error) {
            toast.error(getApiErrorMessage(error, 'Could not submit your build right now.'));
        } finally {
            setSubmitting(false);
            setSubmitStage('');
        }
    };

    return (
        <div
            className="gallery-submit-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gallery-submit-title"
            onClick={resetAndClose}
        >
            <section className="gallery-submit-modal" onClick={(event) => event.stopPropagation()}>
                <header className="gallery-submit-header">
                    <div>
                        <h2 id="gallery-submit-title">Share Your Build</h2>
                        <p>Upload a hardware photo &amp; tag the Tronix365 parts you used.</p>
                    </div>
                    <button
                        type="button"
                        className="gallery-submit-close"
                        onClick={resetAndClose}
                        disabled={submitting}
                        aria-label="Close submission modal"
                    >
                        <X size={20} />
                    </button>
                </header>

                <form className="gallery-submit-form" onSubmit={handleSubmit}>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handleFileChange}
                        className="hidden"
                    />

                    {previewUrl ? (
                        <div className="gallery-submit-field">
                            <span>Build Photo</span>
                            <div className="gallery-submit-preview">
                                <img src={previewUrl} alt="Selected build preview" />
                            </div>
                            <div className="gallery-submit-selected-products">
                                <button
                                    type="button"
                                    className="gallery-submit-secondary"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={submitting}
                                >
                                    <ImagePlus size={15} style={{ display: 'inline', marginRight: 6 }} />
                                    Change photo
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div
                            className={`gallery-submit-dropzone${isDragActive ? ' is-drag-active' : ''}`}
                            role="button"
                            tabIndex={0}
                            onClick={() => fileInputRef.current?.click()}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    fileInputRef.current?.click();
                                }
                            }}
                            onDragEnter={(event) => {
                                event.preventDefault();
                                setIsDragActive(true);
                            }}
                            onDragOver={(event) => {
                                event.preventDefault();
                                setIsDragActive(true);
                            }}
                            onDragLeave={() => setIsDragActive(false)}
                            onDrop={handleDrop}
                        >
                            <UploadCloud size={26} />
                            <strong>Drop your photo here or click to browse</strong>
                            <span>JPG, PNG, WEBP, or GIF · Max 5 MB</span>
                        </div>
                    )}

                    <label className="gallery-submit-field">
                        <span>Caption *</span>
                        <input
                            type="text"
                            className="gallery-submit-input"
                            value={caption}
                            onChange={(event) => setCaption(event.target.value)}
                            maxLength={180}
                            required
                            placeholder="e.g., ESP32 obstacle-avoiding rover with LiDAR"
                        />
                    </label>

                    <label className="gallery-submit-field">
                        <span>Maker Name</span>
                        <input
                            type="text"
                            className="gallery-submit-input"
                            value={makerName}
                            onChange={(event) => setMakerName(event.target.value)}
                            maxLength={120}
                            placeholder="Your name or maker handle"
                        />
                    </label>

                    <div className="gallery-submit-field">
                        <span>Category Tag</span>
                        <div className="gallery-submit-tags" role="group" aria-label="Select category tag">
                            {SUBMISSION_TAGS.map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    className={`gallery-submit-tag-pill${tag === option ? ' is-active' : ''}`}
                                    aria-pressed={tag === option}
                                    onClick={() => setTag(option)}
                                >
                                    {option}
                                </button>
                            ))}
                        </div>
                    </div>

                    {sessions.length > 1 && (
                        <label className="gallery-submit-field">
                            <span>Target Album</span>
                            <select
                                className="gallery-submit-input"
                                value={targetSessionId}
                                onChange={(event) => setTargetSessionId(Number(event.target.value))}
                            >
                                {sessions.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.title}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}

                    <label className="gallery-submit-field">
                        <span>Project Note (Optional)</span>
                        <textarea
                            className="gallery-submit-textarea"
                            value={projectNote}
                            onChange={(event) => setProjectNote(event.target.value)}
                            maxLength={400}
                            placeholder="Wiring tips, microcontroller notes, or what inspired the build..."
                        />
                    </label>

                    <div className="gallery-submit-field">
                        <span>Tag Tronix365 Parts Used ({selectedProducts.length}/{MAX_LINKED_PRODUCTS})</span>
                        <div style={{ position: 'relative' }}>
                            <Search
                                size={16}
                                style={{
                                    position: 'absolute',
                                    left: 12,
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    color: 'var(--gallery-ink-muted)',
                                    pointerEvents: 'none',
                                }}
                            />
                            <input
                                type="search"
                                className="gallery-submit-input"
                                style={{ paddingLeft: 36 }}
                                value={productQuery}
                                onChange={handleProductQueryChange}
                                placeholder="Search Arduino, ESP32, sensors, motors..."
                            />
                        </div>

                        {searchingProducts && (
                            <div style={{ fontSize: 12, color: 'var(--gallery-ink-muted)' }}>
                                Searching Tronix365 catalog…
                            </div>
                        )}

                        {!searchingProducts && productQuery.trim().length >= 2 && (
                            <div className="gallery-submit-product-results">
                                {productResults.length > 0 ? (
                                    productResults.map((product) => {
                                        const isPicked = selectedProducts.some((item) => item.id === product.id);
                                        return (
                                            <button
                                                key={product.id}
                                                type="button"
                                                className="gallery-submit-product-option"
                                                onClick={() => toggleProduct(product)}
                                            >
                                                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                                    {product.image && (
                                                        <img
                                                            src={getGalleryImageUrl(product.image, { width: 96 }) || FALLBACK_GALLERY_IMAGE}
                                                            alt=""
                                                            style={{ width: 26, height: 26, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                                                            onError={(e) => {
                                                                e.currentTarget.style.display = 'none';
                                                            }}
                                                        />
                                                    )}
                                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {product.title}
                                                    </span>
                                                </span>
                                                <span className="gallery-product-chip-price">
                                                    {isPicked ? 'Added ✓' : `₹${formatPrice(product.price, false)} +`}
                                                </span>
                                            </button>
                                        );
                                    })
                                ) : (
                                    <div style={{ padding: '8px 10px', fontSize: 12, color: 'var(--gallery-ink-muted)' }}>
                                        No matching products found.
                                    </div>
                                )}
                            </div>
                        )}

                        {selectedProducts.length > 0 && (
                            <div className="gallery-submit-selected-products">
                                {selectedProducts.map((product) => (
                                    <button
                                        key={product.id}
                                        type="button"
                                        className="gallery-product-chip"
                                        onClick={() => toggleProduct(product)}
                                        aria-label={`Remove ${product.title}`}
                                    >
                                        <span>{product.title}</span>
                                        <X size={14} />
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <footer className="gallery-submit-footer">
                        <button
                            type="button"
                            className="gallery-submit-secondary"
                            onClick={resetAndClose}
                            disabled={submitting}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="gallery-submit-primary"
                            disabled={submitting || (!selectedFile && !uploadedUrl)}
                        >
                            {submitting ? (
                                <>
                                    <LoaderCircle size={16} className="animate-spin" />
                                    {submitStage || 'Submitting…'}
                                </>
                            ) : (
                                <>
                                    <UploadCloud size={16} />
                                    Submit for Review
                                </>
                            )}
                        </button>
                    </footer>
                </form>
            </section>
        </div>
    );
};

const Gallery = () => {
    const [, setSearchParams] = useSearchParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { user, isAuthenticated } = useAuth();

    const [session, setSession] = useState(null);
    const [sessions, setSessions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [switchingSession, setSwitchingSession] = useState(false);
    const [activeTag, setActiveTag] = useState('All');
    const [activePhotoId, setActivePhotoId] = useState(null);
    const [copiedLink, setCopiedLink] = useState(false);
    const [isSubmitOpen, setIsSubmitOpen] = useState(false);
    const [brokenImages, setBrokenImages] = useState(() => new Set());

    const sessionReqSeq = useRef(0);
    const touchStartRef = useRef(null);
    const thumbRefs = useRef([]);
    const copyTimerRef = useRef(null);

    const markBrokenImage = useCallback((src) => {
        if (!src || src === FALLBACK_GALLERY_IMAGE) return;
        setBrokenImages((prev) => {
            if (prev.has(src)) return prev;
            const next = new Set(prev);
            next.add(src);
            return next;
        });
    }, []);

    const resolvePhotoSrc = useCallback(
        (rawUrl, options) => {
            const resolved = getGalleryImageUrl(rawUrl, options);
            if (!resolved || brokenImages.has(resolved)) return FALLBACK_GALLERY_IMAGE;
            return resolved;
        },
        [brokenImages]
    );

    const syncQueryParams = useCallback(
        (nextSession, nextPhotoId, { keepSession = false } = {}) => {
            setSearchParams(
                (prev) => {
                    const next = new URLSearchParams(prev);
                    next.delete('session_id');

                    if (nextSession && (keepSession || nextPhotoId)) {
                        next.set('session', nextSession.slug || String(nextSession.id));
                    } else {
                        next.delete('session');
                    }

                    if (nextPhotoId) {
                        next.set('photo', nextPhotoId);
                    } else {
                        next.delete('photo');
                    }
                    return next;
                },
                { replace: true }
            );
        },
        [setSearchParams]
    );

    useEffect(() => {
        let alive = true;
        const initialQuery = new URLSearchParams(window.location.search);
        const sessionParam = initialQuery.get('session') || initialQuery.get('session_id');
        const photoParam = initialQuery.get('photo');

        const params = {};
        if (sessionParam) {
            if (/^\d+$/.test(sessionParam.trim())) {
                params.session_id = Number(sessionParam.trim());
            } else {
                params.slug = sessionParam.trim();
            }
        }

        const applyLoadedData = (data) => {
            const loadedSessions = Array.isArray(data?.sessions) ? data.sessions : [];
            const rawSession = data?.session || null;
            const normalizedSession = rawSession
                ? { ...rawSession, photos: normalizePhotos(rawSession.photos) }
                : null;

            setSessions(loadedSessions);
            setSession(normalizedSession);

            if (photoParam && normalizedSession?.photos?.length) {
                const byId = normalizedSession.photos.find((item) => item.id === photoParam);
                if (byId) {
                    setActivePhotoId(byId.id);
                } else if (/^\d+$/.test(photoParam)) {
                    const idx = Number(photoParam) - 1;
                    if (idx >= 0 && idx < normalizedSession.photos.length) {
                        setActivePhotoId(normalizedSession.photos[idx].id);
                    }
                }
            }
        };

        client
            .get('/gallery', { params })
            .then(async ({ data }) => {
                if (!alive) return;
                if (!data?.session && sessionParam && Array.isArray(data?.sessions) && data.sessions.length > 0) {
                    const fallbackRes = await client.get('/gallery');
                    if (!alive) return;
                    applyLoadedData(fallbackRes.data);
                    setSearchParams({}, { replace: true });
                    return;
                }
                applyLoadedData(data);
            })
            .catch((error) => console.error('Could not load the gallery:', error))
            .finally(() => {
                if (alive) setLoading(false);
            });

        return () => {
            alive = false;
        };
    }, [setSearchParams]);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        };
    }, []);

    const photos = useMemo(() => session?.photos || [], [session]);

    const uniqueTags = useMemo(() => {
        const seen = new Set();
        const tags = [];
        for (const photo of photos) {
            const tag = (photo.tag || '').trim();
            if (!tag) continue;
            const key = tag.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                tags.push(tag);
            }
        }
        return tags;
    }, [photos]);

    const filteredPhotos = useMemo(() => {
        if (activeTag === 'All') return photos;
        const target = activeTag.toLowerCase();
        return photos.filter((photo) => (photo.tag || '').trim().toLowerCase() === target);
    }, [photos, activeTag]);

    const activeIndex = useMemo(() => {
        if (!activePhotoId) return -1;
        return filteredPhotos.findIndex((photo) => photo.id === activePhotoId);
    }, [activePhotoId, filteredPhotos]);

    const activePhoto = activeIndex >= 0 ? filteredPhotos[activeIndex] : null;

    const openPhoto = useCallback(
        (photo) => {
            if (!photo) return;
            setActivePhotoId(photo.id);
            setCopiedLink(false);
            syncQueryParams(session, photo.id, { keepSession: sessions.length > 1 });
        },
        [session, sessions.length, syncQueryParams]
    );

    const closeLightbox = useCallback(() => {
        setActivePhotoId(null);
        setCopiedLink(false);
        syncQueryParams(session, null, { keepSession: sessions.length > 1 });
    }, [session, sessions.length, syncQueryParams]);

    const stepPhoto = useCallback(
        (delta) => {
            if (filteredPhotos.length <= 1 || activeIndex < 0) return;
            const nextIndex = (activeIndex + delta + filteredPhotos.length) % filteredPhotos.length;
            const nextPhoto = filteredPhotos[nextIndex];
            if (!nextPhoto) return;
            setActivePhotoId(nextPhoto.id);
            setCopiedLink(false);
            syncQueryParams(session, nextPhoto.id, { keepSession: sessions.length > 1 });
        },
        [activeIndex, filteredPhotos, session, sessions.length, syncQueryParams]
    );

    const handleSelectSession = (summary) => {
        if (!summary || summary.id === session?.id) return;
        const reqId = ++sessionReqSeq.current;
        setSwitchingSession(true);
        setActiveTag('All');
        setActivePhotoId(null);
        setCopiedLink(false);
        syncQueryParams(summary, null, { keepSession: true });

        client
            .get('/gallery', { params: { session_id: summary.id } })
            .then(({ data }) => {
                if (reqId !== sessionReqSeq.current) return;
                const loadedSessions = Array.isArray(data?.sessions) ? data.sessions : sessions;
                const rawSession = data?.session || null;
                setSessions(loadedSessions);
                setSession(rawSession ? { ...rawSession, photos: normalizePhotos(rawSession.photos) } : null);
            })
            .catch((error) => {
                if (reqId !== sessionReqSeq.current) return;
                toast.error(getApiErrorMessage(error, 'Could not load that album.'));
            })
            .finally(() => {
                if (reqId === sessionReqSeq.current) setSwitchingSession(false);
            });
    };

    const handleSelectTag = (tag) => {
        setActiveTag(tag);
        if (activePhotoId) {
            setActivePhotoId(null);
            syncQueryParams(session, null, { keepSession: sessions.length > 1 });
        }
    };

    const handleSharePhoto = async (event) => {
        event.stopPropagation();
        if (!activePhoto) return;
        const shareUrl = new URL(window.location.href);
        if (session) {
            shareUrl.searchParams.set('session', session.slug || String(session.id));
        }
        shareUrl.searchParams.set('photo', activePhoto.id);
        shareUrl.searchParams.delete('session_id');
        const linkText = shareUrl.toString();

        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(linkText);
            } else {
                const textarea = document.createElement('textarea');
                textarea.value = linkText;
                textarea.setAttribute('readonly', '');
                textarea.style.position = 'fixed';
                textarea.style.opacity = '0';
                document.body.appendChild(textarea);
                textarea.select();
                const copied = document.execCommand('copy');
                document.body.removeChild(textarea);
                if (!copied) throw new Error('Clipboard copy failed');
            }
            setCopiedLink(true);
            if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
            copyTimerRef.current = setTimeout(() => setCopiedLink(false), 2200);
            toast.success('Photo link copied to clipboard!');
        } catch {
            toast.error('Could not copy link automatically. Copy it from the address bar.');
        }
    };

    const handleOpenSubmitModal = () => {
        if (!isAuthenticated) {
            toast('Please sign in to share your build photo.');
            navigate(`/login?redirect=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
            return;
        }
        setIsSubmitOpen(true);
    };

    useEffect(() => {
        if (!activePhoto && !isSubmitOpen) return undefined;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, [activePhoto, isSubmitOpen]);

    useEffect(() => {
        if (!activePhoto) return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') closeLightbox();
            if (filteredPhotos.length > 1) {
                if (event.key === 'ArrowRight') stepPhoto(1);
                if (event.key === 'ArrowLeft') stepPhoto(-1);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [activePhoto, closeLightbox, filteredPhotos.length, stepPhoto]);

    useEffect(() => {
        if (activeIndex < 0) return;
        const activeThumb = thumbRefs.current[activeIndex];
        if (activeThumb?.scrollIntoView) {
            activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
    }, [activeIndex]);

    const handleLightboxTouchStart = (event) => {
        if (filteredPhotos.length <= 1) return;
        if (event.target.closest('.gallery-lightbox-thumbs')) return;
        const touch = event.touches?.[0];
        if (!touch) return;
        touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    };

    const handleLightboxTouchEnd = (event) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (!start || filteredPhotos.length <= 1) return;
        const touch = event.changedTouches?.[0];
        if (!touch) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            stepPhoto(dx < 0 ? 1 : -1);
        }
    };

    const hasPhotos = Boolean(session && photos.length > 0);
    const seoTitle = session?.title ? `${session.title} | Community Gallery` : 'Gallery | Moments Worth Keeping';
    const seoDescription =
        session?.subtitle ||
        'A curated collection of community builds, robotics projects, and hardware moments from Tronix365.';
    const seoImage = photos[0]?.url ? getGalleryImageUrl(photos[0].url, { width: 1200 }) : undefined;

    return (
        <div className="gallery-page">
            <SEO
                title={seoTitle}
                description={seoDescription}
                keywords="Tronix365 gallery, community builds, robotics, Arduino, ESP32, electronics showcase"
                image={seoImage}
            />
            <main className="gallery-shell">
                <div className="gallery-topline">
                    <span>
                        <Camera size={15} /> TRONIX365 COMMUNITY
                    </span>
                    <div className="gallery-topline-actions">
                        <span className="gallery-edition">
                            {session?.category ? `${session.category.toUpperCase()} SHOWCASE` : 'A COLLECTION OF MOMENTS'}
                        </span>
                    </div>
                </div>

                {!loading && sessions.length > 1 && (
                    <nav className="gallery-albums" aria-label="Gallery albums" style={{ marginTop: 22 }}>
                        {sessions.map((item) => {
                            const isActive = item.id === session?.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    className={`gallery-album-pill${isActive ? ' is-active' : ''}`}
                                    aria-pressed={isActive}
                                    onClick={() => handleSelectSession(item)}
                                >
                                    <span>{item.title}</span>
                                    {item.category && <span className="gallery-album-pill-cat">{item.category}</span>}
                                    <span className="gallery-album-pill-count">
                                        {String(item.photo_count ?? 0).padStart(2, '0')}
                                    </span>
                                </button>
                            );
                        })}
                    </nav>
                )}

                {loading ? (
                    <>
                        <header className="gallery-heading">
                            <div>
                                <p className="gallery-eyebrow">THE PEOPLE. THE PROJECTS. THE LITTLE THINGS.</p>
                                <h1>Community Exhibition</h1>
                                <p className="gallery-subtitle">Loading curated hardware builds and studio moments…</p>
                            </div>
                        </header>
                        <section className="gallery-board" aria-busy="true" aria-label="Loading gallery">
                            <div className="gallery-skeleton-grid">
                                {SKELETON_SIZES.map((size, index) => (
                                    <div key={index} className={`gallery-skeleton-tile gallery-skeleton-tile--${size}`} />
                                ))}
                            </div>
                        </section>
                    </>
                ) : hasPhotos ? (
                    <>
                        <header className="gallery-heading">
                            <div>
                                <p className="gallery-eyebrow">
                                    {session.category
                                        ? `${session.category.toUpperCase()} · TRONIX365 COMMUNITY`
                                        : 'THE PEOPLE. THE PROJECTS. THE LITTLE THINGS.'}
                                </p>
                                <h1>{session.title}</h1>
                                {session.subtitle && <p className="gallery-subtitle">{session.subtitle}</p>}
                            </div>
                            <div className="gallery-heading-actions">
                                <div className="gallery-count">
                                    <strong>{String(filteredPhotos.length).padStart(2, '0')}</strong>
                                    <span>
                                        {activeTag === 'All' ? (
                                            <>
                                                moments
                                                <br />
                                                collected
                                            </>
                                        ) : (
                                            <>
                                                in {activeTag}
                                                <br />
                                                filter
                                            </>
                                        )}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    className="gallery-submit-btn"
                                    onClick={handleOpenSubmitModal}
                                >
                                    <Plus size={16} />
                                    Share Your Build
                                </button>
                            </div>
                        </header>

                        {uniqueTags.length > 0 && (
                            <div className="gallery-filters" role="group" aria-label="Filter photos by tag">
                                {['All', ...uniqueTags].map((tagOption) => {
                                    const isActive = activeTag.toLowerCase() === tagOption.toLowerCase();
                                    return (
                                        <button
                                            key={tagOption}
                                            type="button"
                                            className={`gallery-filter-pill${isActive ? ' is-active' : ''}`}
                                            aria-pressed={isActive}
                                            onClick={() => handleSelectTag(tagOption)}
                                        >
                                            {tagOption}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        <section className="gallery-board" aria-label={`${session.title} photo gallery`}>
                            {switchingSession ? (
                                <div className="gallery-skeleton-grid" aria-busy="true" aria-label="Switching album">
                                    {SKELETON_SIZES.map((size, index) => (
                                        <div
                                            key={index}
                                            className={`gallery-skeleton-tile gallery-skeleton-tile--${size}`}
                                        />
                                    ))}
                                </div>
                            ) : filteredPhotos.length === 0 ? (
                                <div
                                    style={{
                                        padding: '48px 16px',
                                        textAlign: 'center',
                                        color: 'var(--gallery-ink-secondary)',
                                    }}
                                >
                                    <p style={{ margin: '0 0 14px' }}>
                                        No photos found under the “{activeTag}” filter.
                                    </p>
                                    <button
                                        type="button"
                                        className="gallery-filter-pill is-active"
                                        onClick={() => handleSelectTag('All')}
                                    >
                                        Show all photos
                                    </button>
                                </div>
                            ) : (
                                <div className="gallery-grid">
                                    {filteredPhotos.map((photo, index) => {
                                        const gridSrc = resolvePhotoSrc(photo.url, { width: 700 });
                                        const linkedProducts = photo.products || [];
                                        return (
                                            <button
                                                key={photo.id}
                                                className={`gallery-tile gallery-tile--${photo.size || 'medium'}`}
                                                onClick={() => openPhoto(photo)}
                                                type="button"
                                                aria-label={`Open photo ${index + 1}${photo.caption ? `: ${photo.caption}` : ''}`}
                                            >
                                                <span className="gallery-tile-media">
                                                    <img
                                                        className={`gallery-photo--${photo.fit || 'contain'}`}
                                                        src={gridSrc}
                                                        alt={photo.caption || `Gallery moment ${index + 1}`}
                                                        loading={index < 6 ? 'eager' : 'lazy'}
                                                        decoding="async"
                                                        style={getPhotoFramingStyle(photo)}
                                                        onError={() =>
                                                            markBrokenImage(getGalleryImageUrl(photo.url, { width: 700 }))
                                                        }
                                                    />
                                                </span>

                                                {(photo.tag || linkedProducts.length > 0) && (
                                                    <span className="gallery-tile-badges">
                                                        {photo.tag && <span className="gallery-tile-tag">{photo.tag}</span>}
                                                        {linkedProducts.length > 0 && (
                                                            <span className="gallery-tile-products-chip">
                                                                <Cpu size={11} aria-hidden="true" />
                                                                {linkedProducts.length}{' '}
                                                                {linkedProducts.length === 1 ? 'part' : 'parts'} tagged
                                                            </span>
                                                        )}
                                                    </span>
                                                )}

                                                <span className="gallery-tile-number">
                                                    {String(index + 1).padStart(2, '0')}
                                                </span>

                                                <span className="gallery-tile-overlay">
                                                    <span className="gallery-tile-caption">
                                                        {photo.caption || `Moment ${String(index + 1).padStart(2, '0')}`}
                                                    </span>
                                                    {photo.maker_name && (
                                                        <span className="gallery-tile-maker">by {photo.maker_name}</span>
                                                    )}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            <div className="gallery-board-footer">
                                <div className="gallery-board-footer-meta">
                                    <span>Collected with care</span>
                                    <span className="gallery-doodle">✳</span>
                                    <span>Built by Tronix365 makers</span>
                                </div>
                                <button
                                    type="button"
                                    className="gallery-submit-btn"
                                    onClick={handleOpenSubmitModal}
                                >
                                    <UploadCloud size={15} />
                                    Share Your Build
                                </button>
                            </div>
                        </section>
                    </>
                ) : (
                    <section className="gallery-empty">
                        <div className="gallery-empty-mark">
                            <Camera size={28} strokeWidth={1.5} />
                        </div>
                        <p className="gallery-eyebrow">A NEW COLLECTION IS TAKING SHAPE</p>
                        <h1>
                            {session?.title || (
                                <>
                                    Good moments
                                    <br />
                                    are worth keeping.
                                </>
                            )}
                        </h1>
                        <p>
                            {session
                                ? 'This album has no published photos yet. Check back soon or submit your own build.'
                                : 'The gallery is being put together. Come back soon or share your hardware build with the community.'}
                        </p>
                        <div className="gallery-empty-actions">
                            <button type="button" className="gallery-submit-btn" onClick={handleOpenSubmitModal}>
                                <Plus size={16} />
                                Share Your Build
                            </button>
                        </div>
                        <div className="gallery-empty-count">
                            <span>18</span> slots curated for maker stories
                        </div>
                    </section>
                )}

                <footer className="gallery-page-footer">
                    <span>
                        TRONIX365 <i>·</i> LITTLE MOMENTS, BIG MEMORIES
                    </span>
                    <span className="gallery-footer-arrows">
                        <ArrowDownLeft size={18} />
                        <ArrowUpRight size={18} />
                    </span>
                </footer>
            </main>

            {activePhoto && (
                <div
                    className="gallery-lightbox"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Photo viewer"
                    onClick={closeLightbox}
                    onTouchStart={handleLightboxTouchStart}
                    onTouchEnd={handleLightboxTouchEnd}
                >
                    <button
                        type="button"
                        className="gallery-lightbox-close"
                        onClick={closeLightbox}
                        aria-label="Close photo viewer"
                    >
                        <X size={22} />
                    </button>

                    {filteredPhotos.length > 1 && (
                        <button
                            type="button"
                            className="gallery-lightbox-arrow gallery-lightbox-prev"
                            onClick={(event) => {
                                event.stopPropagation();
                                stepPhoto(-1);
                            }}
                            aria-label="Previous photo"
                        >
                            <ChevronLeft size={27} />
                        </button>
                    )}

                    <figure key={activePhoto.id} onClick={(event) => event.stopPropagation()}>
                        <div className="gallery-lightbox-media">
                            <img
                                src={resolvePhotoSrc(activePhoto.url)}
                                alt={activePhoto.caption || `Gallery moment ${activeIndex + 1}`}
                                decoding="async"
                                onError={() => markBrokenImage(getGalleryImageUrl(activePhoto.url))}
                            />
                        </div>

                        <figcaption>
                            <div className="gallery-lightbox-meta">
                                <div className="gallery-lightbox-meta-main">
                                    <span className="gallery-lightbox-caption">
                                        {activePhoto.caption || `Moment ${String(activeIndex + 1).padStart(2, '0')}`}
                                    </span>
                                    {(activePhoto.maker_name || activePhoto.tag) && (
                                        <div className="gallery-lightbox-submeta">
                                            {activePhoto.maker_name && (
                                                <span className="gallery-lightbox-maker">
                                                    Submitted by {activePhoto.maker_name}
                                                </span>
                                            )}
                                            {activePhoto.tag && (
                                                <span className="gallery-lightbox-tag">{activePhoto.tag}</span>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className="gallery-lightbox-actions">
                                    <span className="gallery-lightbox-counter">
                                        {String(activeIndex + 1).padStart(2, '0')} /{' '}
                                        {String(filteredPhotos.length).padStart(2, '0')}
                                    </span>
                                    <button
                                        type="button"
                                        className={`gallery-share-btn${copiedLink ? ' is-copied' : ''}`}
                                        onClick={handleSharePhoto}
                                        aria-label="Copy link to this photo"
                                    >
                                        {copiedLink ? <Check size={15} /> : <Share2 size={15} />}
                                        <span>{copiedLink ? 'Copied' : 'Share'}</span>
                                    </button>
                                </div>
                            </div>

                            {activePhoto.products?.length > 0 && (
                                <div className="gallery-lightbox-products" aria-label="Parts Used in This Build">
                                    <span className="gallery-lightbox-products-label">Parts Used in This Build</span>
                                    {activePhoto.products.map((product) => (
                                        <Link
                                            key={product.id}
                                            to={`/product/${product.slug || slugify(product.title)}`}
                                            className="gallery-product-chip"
                                        >
                                            {product.image && (
                                                <img
                                                    src={resolvePhotoSrc(product.image, { width: 120 })}
                                                    alt=""
                                                    loading="lazy"
                                                    onError={() =>
                                                        markBrokenImage(getGalleryImageUrl(product.image, { width: 120 }))
                                                    }
                                                />
                                            )}
                                            <span>{product.title}</span>
                                            {product.price !== undefined && product.price !== null && (
                                                <span className="gallery-product-chip-price">
                                                    ₹{formatPrice(product.price, false)}
                                                </span>
                                            )}
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </figcaption>
                    </figure>

                    {filteredPhotos.length > 1 && (
                        <>
                            <button
                                type="button"
                                className="gallery-lightbox-arrow gallery-lightbox-next"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    stepPhoto(1);
                                }}
                                aria-label="Next photo"
                            >
                                <ChevronRight size={27} />
                            </button>

                            <div
                                className="gallery-lightbox-thumbs"
                                role="region"
                                aria-label="Gallery thumbnails"
                                onClick={(event) => event.stopPropagation()}
                            >
                                {filteredPhotos.map((thumb, idx) => {
                                    const isActive = idx === activeIndex;
                                    return (
                                        <button
                                            key={thumb.id}
                                            ref={(node) => {
                                                thumbRefs.current[idx] = node;
                                            }}
                                            type="button"
                                            className={`gallery-lightbox-thumb${isActive ? ' is-active' : ''}`}
                                            aria-current={isActive ? 'true' : undefined}
                                            aria-label={`Jump to photo ${idx + 1}${thumb.caption ? `: ${thumb.caption}` : ''}`}
                                            onClick={() => openPhoto(thumb)}
                                        >
                                            <img
                                                src={resolvePhotoSrc(thumb.url, { width: 160 })}
                                                alt=""
                                                loading="lazy"
                                                decoding="async"
                                                onError={() =>
                                                    markBrokenImage(getGalleryImageUrl(thumb.url, { width: 160 }))
                                                }
                                            />
                                        </button>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>
            )}

            {isSubmitOpen && (
                <CommunitySubmitModal
                    onClose={() => setIsSubmitOpen(false)}
                    sessions={sessions}
                    activeSessionId={session?.id || 1}
                    defaultMakerName={user?.full_name || ''}
                />
            )}
        </div>
    );
};

export default Gallery;

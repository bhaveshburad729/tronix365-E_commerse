import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CheckCircle2, GripVertical, Images, LoaderCircle, Maximize2, SlidersHorizontal, Trash2, UploadCloud, X } from 'lucide-react';
import client from '../../api/client';
import { getImageUrl } from '../../utils/imageUtils';
import './GalleryManager.css';
import '../../pages/Gallery.css';

const PHOTO_COUNT = 18;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const niceCaption = (filename = '') => filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
const DEFAULT_SIZES = ['large', 'medium', 'small', 'medium', 'large', 'small', 'medium', 'small', 'medium', 'small', 'large', 'medium', 'small', 'medium', 'small', 'medium', 'large', 'medium'];

const GalleryManager = () => {
    const fileRef = useRef(null);
    const previewUrls = useRef([]);
    const [title, setTitle] = useState('Capture the moment');
    const [subtitle, setSubtitle] = useState('The people, projects and little things that make our community.');
    const [photos, setPhotos] = useState([]);
    const [selectedPhotos, setSelectedPhotos] = useState(() => new Set());
    const [selectedFiles, setSelectedFiles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploadProgress, setUploadProgress] = useState('');
    const [draggedIndex, setDraggedIndex] = useState(null);
    const [dragOverIndex, setDragOverIndex] = useState(null);
    const [isPreviewOpen, setIsPreviewOpen] = useState(false);
    const [adjustingIndex, setAdjustingIndex] = useState(null);
    const pointerOrigin = useRef(null);
    const resizeOrigin = useRef(null);

    useEffect(() => {
        client.get('/admin/gallery')
            .then(({ data }) => {
                const session = data?.session;
                if (session) {
                    setTitle(session.title || 'Capture the moment');
                    setSubtitle(session.subtitle || '');
                    setPhotos((session.photos || []).map((photo) => ({ fit: 'contain', zoom: 1, position_x: 50, position_y: 50, size: 'medium', ...photo })));
                }
            })
            .catch((error) => {
                console.error('Could not load saved gallery:', error);
                toast.error(error.response?.data?.detail || 'Could not load gallery settings');
            })
            .finally(() => setLoading(false));
        return () => previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
    }, []);

    const choosePhotos = (event) => {
        const files = Array.from(event.target.files || []);
        event.target.value = '';
        if (!files.length) return;
        if (files.length !== PHOTO_COUNT) {
            toast.error(`Select exactly ${PHOTO_COUNT} photos to build this gallery.`);
            return;
        }
        const invalid = files.find((file) => !ALLOWED_TYPES.has(file.type) || file.size > MAX_FILE_BYTES);
        if (invalid) {
            toast.error(`${invalid.name}: use JPG, PNG, WEBP or GIF under 5 MB.`);
            return;
        }

        previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
        previewUrls.current = files.map((file) => URL.createObjectURL(file));
        setSelectedFiles(files);
        setPhotos(files.map((file, index) => ({
            url: previewUrls.current[index],
            caption: niceCaption(file.name),
            filename: file.name,
            local: true,
            size: DEFAULT_SIZES[index],
            fit: 'contain',
            zoom: 1,
            position_x: 50,
            position_y: 50,
        })));
    };

    const movePhoto = (from, to) => {
        if (from === null || from === to || to < 0 || to >= photos.length) return;
        const nextPhotos = [...photos];
        [nextPhotos[from], nextPhotos[to]] = [nextPhotos[to], nextPhotos[from]];
        setPhotos(nextPhotos);
        if (selectedFiles.length) {
            const nextFiles = [...selectedFiles];
            [nextFiles[from], nextFiles[to]] = [nextFiles[to], nextFiles[from]];
            setSelectedFiles(nextFiles);
        }
    };

    const setPhotoSize = (index, size) => {
        setPhotos((current) => current.map((photo, photoIndex) => photoIndex === index ? { ...photo, size } : photo));
    };

    const togglePhotoSelection = (url) => {
        setSelectedPhotos((current) => {
            const next = new Set(current);
            if (next.has(url)) next.delete(url);
            else next.add(url);
            return next;
        });
    };

    const toggleSelectAll = () => {
        const allSelected = photos.length > 0 && photos.every((photo) => selectedPhotos.has(photo.url));
        setSelectedPhotos(allSelected ? new Set() : new Set(photos.map((photo) => photo.url)));
    };

    const deleteSelectedPhotos = async () => {
        const count = photos.filter((photo) => selectedPhotos.has(photo.url)).length;
        if (!count || !window.confirm(`Remove ${count} selected photo${count === 1 ? '' : 's'} from this gallery now?`)) return;
        const removedIndexes = new Set(photos.flatMap((photo, index) => selectedPhotos.has(photo.url) ? [index] : []));
        const nextPhotos = photos.filter((photo) => !selectedPhotos.has(photo.url));
        const applyRemoval = (next) => {
            setPhotos(next);
            setSelectedFiles((current) => current.filter((_, index) => !removedIndexes.has(index)));
            if (adjustingIndex !== null) {
                if (removedIndexes.has(adjustingIndex)) closePhotoEditor();
                else setAdjustingIndex((index) => index - [...removedIndexes].filter((removedIndex) => removedIndex < index).length);
            }
            setSelectedPhotos(new Set());
        };

        if (selectedFiles.length) {
            applyRemoval(nextPhotos);
            toast.success(`${count} photo${count === 1 ? '' : 's'} removed from the draft. Publish to save.`);
            return;
        }

        setSaving(true);
        setUploadProgress('Removing selected photos…');
        try {
            const payloadPhotos = nextPhotos.map(({ url, caption, size, fit, zoom, position_x, position_y }) => ({ url, caption, size, fit, zoom, position_x, position_y }));
            const { data } = await client.put('/admin/gallery', { title: title.trim(), subtitle: subtitle.trim(), photos: payloadPhotos });
            applyRemoval(data.session?.photos || nextPhotos);
            toast.success(`${count} photo${count === 1 ? '' : 's'} deleted from the gallery.`);
        } catch (error) {
            console.error('Gallery photo deletion failed:', error);
            toast.error(error.response?.data?.detail || error.message || 'Could not delete the selected photos');
        } finally {
            setSaving(false);
            setUploadProgress('');
        }
    };

    const updatePhoto = (index, updates) => {
        setPhotos((current) => current.map((photo, photoIndex) => photoIndex === index ? { ...photo, ...updates } : photo));
    };

    const startPhotoPan = (event) => {
        if (event.button !== 0 || adjustingIndex === null) return;
        if (event.target.closest('.gallery-adjust-resize-handle')) return;
        const frame = event.currentTarget;
        frame.setPointerCapture(event.pointerId);
        pointerOrigin.current = {
            pointerId: event.pointerId,
            clientX: event.clientX,
            clientY: event.clientY,
            width: frame.clientWidth,
            height: frame.clientHeight,
            positionX: photos[adjustingIndex]?.position_x ?? 50,
            positionY: photos[adjustingIndex]?.position_y ?? 50,
        };
    };

    const movePhotoPan = (event) => {
        const origin = pointerOrigin.current;
        if (resizeOrigin.current || !origin || origin.pointerId !== event.pointerId || adjustingIndex === null) return;
        const position_x = Math.max(0, Math.min(100, origin.positionX - ((event.clientX - origin.clientX) / origin.width) * 100));
        const position_y = Math.max(0, Math.min(100, origin.positionY - ((event.clientY - origin.clientY) / origin.height) * 100));
        updatePhoto(adjustingIndex, { position_x, position_y });
    };

    const startPhotoResize = (event) => {
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        resizeOrigin.current = {
            pointerId: event.pointerId,
            clientX: event.clientX,
            clientY: event.clientY,
            zoom: photos[adjustingIndex]?.zoom || 1,
        };
    };

    const movePhotoResize = (event) => {
        const origin = resizeOrigin.current;
        if (!origin || origin.pointerId !== event.pointerId || adjustingIndex === null) return;
        const change = ((event.clientX - origin.clientX) + (event.clientY - origin.clientY)) / 220;
        const zoom = Math.max(1, Math.min(3, origin.zoom + change));
        updatePhoto(adjustingIndex, { zoom });
    };

    const closePhotoEditor = () => {
        setAdjustingIndex(null);
        pointerOrigin.current = null;
        resizeOrigin.current = null;
    };

    const saveGallery = async (event) => {
        event.preventDefault();
        if (!title.trim()) return toast.error('Add a title for the gallery.');
        if (photos.length > PHOTO_COUNT) return toast.error(`A gallery can contain up to ${PHOTO_COUNT} photos.`);

        setSaving(true);
        try {
            let savedPhotos = photos;
            if (selectedFiles.length) {
                const uploaded = new Array(selectedFiles.length);
                const failures = [];
                let nextIndex = 0;
                const workers = Array.from({ length: 3 }, async () => {
                    while (nextIndex < selectedFiles.length) {
                        const index = nextIndex++;
                        setUploadProgress(`Uploading photo ${index + 1} of ${selectedFiles.length}…`);
                        const body = new FormData();
                        body.append('file', selectedFiles[index]);
                        try {
                            const response = await client.post('/upload?folder=tronix365_gallery', body, {
                                headers: { 'Content-Type': 'multipart/form-data' },
                            });
                            if (!response.data?.url) throw new Error('Upload returned no image URL');
                            const photo = photos[index] || {};
                            uploaded[index] = {
                                url: response.data.url,
                                caption: photo.caption || '',
                                size: photo.size || 'medium',
                                fit: photo.fit || 'contain',
                                zoom: photo.zoom || 1,
                                position_x: photo.position_x ?? 50,
                                position_y: photo.position_y ?? 50,
                            };
                        } catch (error) {
                            failures.push(`${selectedFiles[index].name}: ${error.response?.data?.detail || error.message}`);
                        }
                    }
                });
                await Promise.all(workers);
                if (failures.length) throw new Error(`Could not upload ${failures.length} photo${failures.length > 1 ? 's' : ''}. ${failures[0]}`);
                savedPhotos = uploaded;
            }

            setUploadProgress('Publishing gallery…');
            const { data } = await client.put('/admin/gallery', { title: title.trim(), subtitle: subtitle.trim(), photos: savedPhotos });
            setPhotos(data.session.photos || savedPhotos);
            setSelectedFiles([]);
            setSelectedPhotos(new Set());
            previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
            previewUrls.current = [];
            toast.success(`Gallery published with ${savedPhotos.length} photo${savedPhotos.length === 1 ? '' : 's'}.`);
        } catch (error) {
            console.error('Gallery save failed:', error);
            toast.error(error.response?.data?.detail || error.message || 'Could not save the gallery');
        } finally {
            setSaving(false);
            setUploadProgress('');
        }
    };

    if (loading) return <div className="p-8 text-center text-gray-400">Loading gallery…</div>;

    return (
        <>
        <form onSubmit={saveGallery} className="space-y-7 p-4 sm:p-7">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <div className="mb-2 flex items-center gap-2 text-violet-300"><Images size={19} /><span className="text-xs font-bold uppercase tracking-[.16em]">Community gallery</span></div>
                    <h2 className="text-2xl font-bold text-white">Create a photo session</h2>
                    <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-400">Select 18 original photos, then drag them to arrange the collage. Set each photo to small, medium, or large to control how much space it gets. Photos are optimized and saved to the Tronix365 media store.</p>
                </div>
                <button type="button" onClick={() => setIsPreviewOpen(true)} className="shrink-0 rounded-lg border border-white/10 px-4 py-2.5 text-center text-sm font-semibold text-gray-200 transition-colors hover:bg-white/5">Preview current layout</button>
            </div>

            <div className="grid gap-4 rounded-xl border border-white/10 bg-black/10 p-4 sm:grid-cols-2 sm:p-5">
                <label className="space-y-2 text-sm font-medium text-gray-300">
                    Session title
                    <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required className="w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2.5 text-white outline-none focus:border-violet-400" placeholder="Capture the moment" />
                </label>
                <label className="space-y-2 text-sm font-medium text-gray-300">
                    Short description
                    <input value={subtitle} onChange={(event) => setSubtitle(event.target.value)} maxLength={240} className="w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2.5 text-white outline-none focus:border-violet-400" placeholder="A note about this collection" />
                </label>
            </div>

            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                    <h3 className="font-semibold text-white">Arrange your collage <span className="text-gray-500">{photos.length}/{PHOTO_COUNT}</span></h3>
                    <p className="mt-1 text-xs text-gray-500">Select photos to remove them, or drag to change their order. Choose a size on each tile.</p>
                </div>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={choosePhotos} className="hidden" />
                <div className="flex flex-wrap items-center gap-2">
                    {photos.length > 0 && <>
                        <label className="gallery-manager-select-all"><input type="checkbox" checked={photos.every((photo) => selectedPhotos.has(photo.url))} onChange={toggleSelectAll} aria-label="Select all gallery photos" />Select all</label>
                        {selectedPhotos.size > 0 && <button type="button" onClick={deleteSelectedPhotos} disabled={saving} className="gallery-manager-delete-selected"><Trash2 size={16} />{saving ? 'Deleting…' : `Delete selected (${selectedPhotos.size})`}</button>}
                    </>}
                    <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-lg border border-violet-400/40 bg-violet-500/10 px-4 py-2.5 text-sm font-bold text-violet-200 transition-colors hover:bg-violet-500/20">
                        <UploadCloud size={17} /> {photos.length ? 'Choose 18 new photos' : 'Choose 18 photos'}
                    </button>
                </div>
            </div>

            {photos.length > 0 ? (
                <div className="gallery-manager-grid">
                    {photos.map((photo, index) => (
                        <article
                            key={`${photo.url}-${index}`}
                            className={`gallery-manager-tile${draggedIndex === index ? ' is-dragging' : ''}${dragOverIndex === index ? ' is-drop-target' : ''}`}
                            data-size={photo.size || 'medium'}
                            draggable={!saving}
                            onDragStart={(event) => {
                                if (event.target.closest('button')) {
                                    event.preventDefault();
                                    return;
                                }
                                event.dataTransfer.effectAllowed = 'move';
                                event.dataTransfer.setData('text/plain', String(index));
                                setDraggedIndex(index);
                            }}
                            onDragOver={(event) => { event.preventDefault(); setDragOverIndex(index); }}
                            onDrop={(event) => {
                                event.preventDefault();
                                const rawIndex = event.dataTransfer.getData('text/plain');
                                const from = rawIndex === '' ? draggedIndex : Number(rawIndex);
                                movePhoto(Number.isInteger(from) ? from : draggedIndex, index);
                                setDraggedIndex(null);
                                setDragOverIndex(null);
                            }}
                            onDragEnd={() => { setDraggedIndex(null); setDragOverIndex(null); }}
                        >
                            <label className={`gallery-manager-select${selectedPhotos.has(photo.url) ? ' is-selected' : ''}`} onClick={(event) => event.stopPropagation()} title={`Select photo ${index + 1}`}>
                                <input type="checkbox" checked={selectedPhotos.has(photo.url)} onChange={() => togglePhotoSelection(photo.url)} aria-label={`Select photo ${index + 1}`} />
                            </label>
                            <div
                                className="gallery-manager-image"
                                role="button"
                                tabIndex={0}
                                onClick={() => setAdjustingIndex(index)}
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault();
                                        setAdjustingIndex(index);
                                    }
                                }}
                                aria-label={`Open photo ${index + 1} to adjust its framing`}
                                title="Click to open and adjust this photo"
                            >
                                <img
                                    src={photo.local ? photo.url : getImageUrl(photo.url)}
                                    alt={photo.caption || `Photo ${index + 1}`}
                                    style={{ objectFit: photo.fit || 'contain', objectPosition: `${photo.position_x ?? 50}% ${photo.position_y ?? 50}%`, transform: `scale(${photo.zoom || 1})` }}
                                />
                                <span className="gallery-manager-number">{String(index + 1).padStart(2, '0')}</span>
                                <span className="gallery-manager-grip" aria-hidden="true"><GripVertical size={18} /></span>
                                <span className="gallery-manager-open-hint">Click image to edit</span>
                            </div>
                            <div className="gallery-manager-controls">
                                <button type="button" className="gallery-manager-adjust" onClick={() => setAdjustingIndex(index)} title={`Adjust photo ${index + 1}`} aria-label={`Adjust photo ${index + 1}`}><SlidersHorizontal size={14} /></button>
                                <div className="gallery-manager-size-group" role="group" aria-label={`Display size for photo ${index + 1}`}>
                                    {['small', 'medium', 'large'].map((size) => (
                                        <button key={size} type="button" aria-pressed={(photo.size || 'medium') === size} onClick={() => setPhotoSize(index, size)} title={`${size[0].toUpperCase()}${size.slice(1)} display size`}>
                                            {size[0].toUpperCase()}
                                        </button>
                                    ))}
                                </div>
                                <span className="gallery-manager-size-label">{photo.size || 'medium'}</span>
                                <div className="gallery-manager-move">
                                    <button type="button" disabled={index === 0 || saving} onClick={() => movePhoto(index, index - 1)} aria-label={`Move photo ${index + 1} earlier`}><ArrowUp size={14} /></button>
                                    <button type="button" disabled={index === photos.length - 1 || saving} onClick={() => movePhoto(index, index + 1)} aria-label={`Move photo ${index + 1} later`}><ArrowDown size={14} /></button>
                                </div>
                            </div>
                            <p className="gallery-manager-filename" title={photo.filename || photo.caption}>{photo.filename || photo.caption || 'Gallery photo'}</p>
                        </article>
                    ))}
                </div>
            ) : (
                <button type="button" onClick={() => fileRef.current?.click()} className="flex min-h-52 w-full flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-black/10 px-6 text-center transition-colors hover:border-violet-400/50 hover:bg-violet-500/5">
                    <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-white/5 text-violet-300"><UploadCloud size={21} /></span>
                    <span className="font-semibold text-gray-200">Choose the 18 original photos</span>
                    <span className="mt-1 text-xs text-gray-500">JPG, PNG, WEBP or GIF · up to 5 MB per image</span>
                </button>
            )}

            <div className="flex flex-col justify-between gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center">
                <div className="flex min-h-5 items-center gap-2 text-xs text-gray-400" aria-live="polite">
                    {saving ? <><LoaderCircle className="animate-spin text-violet-300" size={15} />{uploadProgress}</> : <><CheckCircle2 className="text-emerald-400" size={15} />Ready to publish {photos.length} photo{photos.length === 1 ? '' : 's'} (up to 18)</>}
                </div>
                <button type="submit" disabled={saving || photos.length > PHOTO_COUNT} className="rounded-lg bg-violet-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-violet-950/40 transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-45">
                    {saving ? 'Saving gallery…' : 'Publish gallery'}
                </button>
            </div>
        </form>

        {isPreviewOpen && (
            <div className="gallery-preview-backdrop" role="dialog" aria-modal="true" aria-label="Preview gallery layout" onClick={() => setIsPreviewOpen(false)}>
                <section className="gallery-preview-window" onClick={(event) => event.stopPropagation()}>
                    <div className="gallery-preview-toolbar">
                        <div><strong>Live gallery preview</strong><span>Unsaved changes are included</span></div>
                        <button type="button" onClick={() => setIsPreviewOpen(false)} aria-label="Close preview"><X size={20} /></button>
                    </div>
                    {photos.length ? (
                        <div className="gallery-preview-content">
                            <header className="gallery-heading">
                                <div>
                                    <p className="gallery-eyebrow">THE PEOPLE. THE PROJECTS. THE LITTLE THINGS.</p>
                                    <h1>{title || 'Capture the moment'}</h1>
                                    {subtitle && <p className="gallery-subtitle">{subtitle}</p>}
                                </div>
                                <div className="gallery-count"><strong>{String(photos.length).padStart(2, '0')}</strong><span>moments<br />collected</span></div>
                            </header>
                            <section className="gallery-board">
                                <div className="gallery-grid">
                                    {photos.map((photo, index) => (
                                        <button key={`${photo.url}-${index}`} type="button" className={`gallery-tile gallery-tile--${photo.size || 'medium'}`} onClick={() => setAdjustingIndex(index)} aria-label={`Adjust photo ${index + 1}`}>
                                            <img
                                                className={`gallery-photo--${photo.fit || 'contain'}`}
                                                src={photo.local ? photo.url : getImageUrl(photo.url)}
                                                alt={photo.caption || `Gallery photo ${index + 1}`}
                                                style={{ objectPosition: `${photo.position_x ?? 50}% ${photo.position_y ?? 50}%`, transform: `scale(${photo.zoom || 1})` }}
                                            />
                                            <span className="gallery-tile-caption">{photo.caption || `Moment ${String(index + 1).padStart(2, '0')}`}</span>
                                            <span className="gallery-tile-number">{String(index + 1).padStart(2, '0')}</span>
                                        </button>
                                    ))}
                                </div>
                                <div className="gallery-board-footer"><span>Collected with care</span><span className="gallery-doodle">✳</span><span>Made for remembering</span></div>
                            </section>
                        </div>
                    ) : (
                        <div className="gallery-preview-empty">Choose photos to preview the collage. Your layout will appear here before you publish.</div>
                    )}
                </section>
            </div>
        )}

        {adjustingIndex !== null && photos[adjustingIndex] && (
            <div className="gallery-adjust-backdrop" role="dialog" aria-modal="true" aria-label={`Adjust photo ${adjustingIndex + 1}`} onClick={closePhotoEditor}>
                <section className="gallery-adjust-window" onClick={(event) => event.stopPropagation()}>
                    <div className="gallery-adjust-toolbar">
                        <div><strong>Adjust photo {String(adjustingIndex + 1).padStart(2, '0')}</strong><span>Drag the photo to position it. Drag the corner handle to resize.</span></div>
                        <div className="gallery-adjust-toolbar-actions">
                            <div className="gallery-adjust-order">
                                <button type="button" disabled={adjustingIndex === 0} onClick={() => { movePhoto(adjustingIndex, adjustingIndex - 1); setAdjustingIndex(adjustingIndex - 1); }} aria-label="Move photo earlier"><ArrowLeft size={16} /></button>
                                <span>{adjustingIndex + 1} / {photos.length}</span>
                                <button type="button" disabled={adjustingIndex === photos.length - 1} onClick={() => { movePhoto(adjustingIndex, adjustingIndex + 1); setAdjustingIndex(adjustingIndex + 1); }} aria-label="Move photo later"><ArrowRight size={16} /></button>
                            </div>
                            <button type="button" onClick={closePhotoEditor} aria-label="Close photo adjustment"><X size={20} /></button>
                        </div>
                    </div>
                    <div
                        className="gallery-adjust-stage"
                        onPointerDown={startPhotoPan}
                        onPointerMove={movePhotoPan}
                        onPointerUp={() => { pointerOrigin.current = null; }}
                        onPointerCancel={() => { pointerOrigin.current = null; }}
                    >
                        <img
                            src={photos[adjustingIndex].local ? photos[adjustingIndex].url : getImageUrl(photos[adjustingIndex].url)}
                            alt={photos[adjustingIndex].caption || `Gallery photo ${adjustingIndex + 1}`}
                            style={{ objectFit: photos[adjustingIndex].fit || 'contain', objectPosition: `${photos[adjustingIndex].position_x ?? 50}% ${photos[adjustingIndex].position_y ?? 50}%`, transform: `scale(${photos[adjustingIndex].zoom || 1})` }}
                        />
                        <span>Drag to frame · {photos[adjustingIndex].fit === 'cover' ? 'Fill frame' : 'Full image'}</span>
                        <button
                            type="button"
                            className="gallery-adjust-resize-handle"
                            title="Drag to resize or zoom the photo"
                            aria-label="Drag to resize or zoom the photo"
                            onPointerDown={startPhotoResize}
                            onPointerMove={movePhotoResize}
                            onPointerUp={() => { resizeOrigin.current = null; }}
                            onPointerCancel={() => { resizeOrigin.current = null; }}
                        ><Maximize2 size={17} /></button>
                    </div>
                    <div className="gallery-adjust-options">
                        <div className="gallery-adjust-size-row">
                            <span>Grid tile size</span>
                            <div className="gallery-manager-size-group" role="group" aria-label="Grid tile size">
                                {['small', 'medium', 'large'].map((size) => (
                                    <button key={size} type="button" aria-pressed={(photos[adjustingIndex].size || 'medium') === size} onClick={() => setPhotoSize(adjustingIndex, size)} title={`${size[0].toUpperCase()}${size.slice(1)} grid size`}>{size[0].toUpperCase()}</button>
                                ))}
                            </div>
                            <span>{photos[adjustingIndex].size || 'medium'}</span>
                        </div>
                        <div className="gallery-adjust-fit" role="group" aria-label="Image fit">
                            <button type="button" aria-pressed={(photos[adjustingIndex].fit || 'contain') === 'contain'} onClick={() => updatePhoto(adjustingIndex, { fit: 'contain' })}>Show full photo</button>
                            <button type="button" aria-pressed={photos[adjustingIndex].fit === 'cover'} onClick={() => updatePhoto(adjustingIndex, { fit: 'cover' })}>Fill frame</button>
                        </div>
                        <label className="gallery-adjust-zoom">Zoom <span>{Number(photos[adjustingIndex].zoom || 1).toFixed(1)}×</span>
                            <input type="range" min="1" max="3" step="0.05" value={photos[adjustingIndex].zoom || 1} onChange={(event) => updatePhoto(adjustingIndex, { zoom: Number(event.target.value) })} />
                        </label>
                        <p>“Show full photo” keeps the whole image visible. Choose “Fill frame” and drag to select which part appears.</p>
                        <button type="button" className="gallery-adjust-done" onClick={closePhotoEditor}>Done</button>
                    </div>
                </section>
            </div>
        )}
        </>
    );
};

export default GalleryManager;

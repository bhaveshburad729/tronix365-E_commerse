import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowDown, ArrowUp, CheckCircle2, Images, LoaderCircle, UploadCloud } from 'lucide-react';
import client from '../../api/client';
import { getImageUrl } from '../../utils/imageUtils';

const PHOTO_COUNT = 18;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const niceCaption = (filename = '') => filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

const GalleryManager = () => {
    const fileRef = useRef(null);
    const previewUrls = useRef([]);
    const [title, setTitle] = useState('Capture the moment');
    const [subtitle, setSubtitle] = useState('The people, projects and little things that make our community.');
    const [photos, setPhotos] = useState([]);
    const [selectedFiles, setSelectedFiles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploadProgress, setUploadProgress] = useState('');

    useEffect(() => {
        client.get('/admin/gallery')
            .then(({ data }) => {
                const session = data?.session;
                if (session) {
                    setTitle(session.title || 'Capture the moment');
                    setSubtitle(session.subtitle || '');
                    setPhotos(session.photos || []);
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
        })));
    };

    const movePhoto = (from, to) => {
        if (to < 0 || to >= photos.length) return;
        const nextPhotos = [...photos];
        [nextPhotos[from], nextPhotos[to]] = [nextPhotos[to], nextPhotos[from]];
        setPhotos(nextPhotos);
        if (selectedFiles.length) {
            const nextFiles = [...selectedFiles];
            [nextFiles[from], nextFiles[to]] = [nextFiles[to], nextFiles[from]];
            setSelectedFiles(nextFiles);
        }
    };

    const saveGallery = async (event) => {
        event.preventDefault();
        if (!title.trim()) return toast.error('Add a title for the gallery.');
        if (photos.length !== PHOTO_COUNT) return toast.error(`Add all ${PHOTO_COUNT} photos before publishing.`);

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
                            uploaded[index] = { url: response.data.url, caption: photos[index]?.caption || '' };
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
            previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
            previewUrls.current = [];
            toast.success('Gallery published with all 18 photos.');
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
        <form onSubmit={saveGallery} className="space-y-7 p-4 sm:p-7">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <div className="mb-2 flex items-center gap-2 text-violet-300"><Images size={19} /><span className="text-xs font-bold uppercase tracking-[.16em]">Community gallery</span></div>
                    <h2 className="text-2xl font-bold text-white">Create a photo session</h2>
                    <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-400">Select 18 original photos, arrange their order, and publish a scrapbook style collage. Photos are optimized and saved to the Tronix365 media store.</p>
                </div>
                <a href="/gallery" target="_blank" rel="noreferrer" className="shrink-0 rounded-lg border border-white/10 px-4 py-2.5 text-center text-sm font-semibold text-gray-200 transition-colors hover:bg-white/5">Preview public page ↗</a>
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
                    <h3 className="font-semibold text-white">Photo order <span className="text-gray-500">{photos.length}/{PHOTO_COUNT}</span></h3>
                    <p className="mt-1 text-xs text-gray-500">Use the arrows to arrange the collage. Choosing a new set replaces the current 18 photos.</p>
                </div>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={choosePhotos} className="hidden" />
                <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-lg border border-violet-400/40 bg-violet-500/10 px-4 py-2.5 text-sm font-bold text-violet-200 transition-colors hover:bg-violet-500/20">
                    <UploadCloud size={17} /> {photos.length ? 'Choose 18 new photos' : 'Choose 18 photos'}
                </button>
            </div>

            {photos.length > 0 ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                    {photos.map((photo, index) => (
                        <div key={`${photo.url}-${index}`} className="overflow-hidden rounded-lg border border-white/10 bg-slate-950/60">
                            <div className="relative aspect-[4/3]">
                                <img src={photo.local ? photo.url : getImageUrl(photo.url)} alt={photo.caption || `Photo ${index + 1}`} className="h-full w-full object-cover" />
                                <span className="absolute left-2 top-2 rounded bg-black/75 px-2 py-1 text-[10px] font-bold text-white">{String(index + 1).padStart(2, '0')}</span>
                                <div className="absolute bottom-2 right-2 flex gap-1">
                                    <button type="button" disabled={index === 0 || saving} onClick={() => movePhoto(index, index - 1)} aria-label={`Move photo ${index + 1} earlier`} className="grid h-8 w-8 place-items-center rounded-md bg-black/75 text-white hover:bg-violet-600 disabled:cursor-not-allowed disabled:opacity-35"><ArrowUp size={15} /></button>
                                    <button type="button" disabled={index === photos.length - 1 || saving} onClick={() => movePhoto(index, index + 1)} aria-label={`Move photo ${index + 1} later`} className="grid h-8 w-8 place-items-center rounded-md bg-black/75 text-white hover:bg-violet-600 disabled:cursor-not-allowed disabled:opacity-35"><ArrowDown size={15} /></button>
                                </div>
                            </div>
                            <p className="truncate px-2.5 py-2 text-xs text-gray-400" title={photo.filename || photo.caption}>{photo.filename || photo.caption || 'Gallery photo'}</p>
                        </div>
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
                    {saving ? <><LoaderCircle className="animate-spin text-violet-300" size={15} />{uploadProgress}</> : photos.length === PHOTO_COUNT ? <><CheckCircle2 className="text-emerald-400" size={15} />Ready to publish all 18 photos</> : <span>Gallery will be public after all 18 photos are added.</span>}
                </div>
                <button type="submit" disabled={saving || photos.length !== PHOTO_COUNT} className="rounded-lg bg-violet-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-violet-950/40 transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-45">
                    {saving ? 'Saving gallery…' : 'Publish gallery'}
                </button>
            </div>
        </form>
    );
};

export default GalleryManager;

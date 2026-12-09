import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    Check,
    CheckCircle2,
    ExternalLink,
    Eye,
    EyeOff,
    FolderPlus,
    GripVertical,
    Images,
    LayoutGrid,
    LoaderCircle,
    Maximize2,
    Plus,
    RefreshCw,
    RotateCcw,
    Search,
    SlidersHorizontal,
    Trash2,
    UploadCloud,
    X,
} from 'lucide-react';
import client from '../../api/client';
import { FALLBACK_GALLERY_IMAGE, getGalleryImageUrl } from '../../utils/imageUtils';
import './GalleryManager.css';
import '../../pages/Gallery.css';

const PHOTO_COUNT = 18;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_LINKED_PRODUCTS = 6;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp|gif)$/i;

const DEFAULT_SIZES = [
    'large', 'medium', 'small', 'medium', 'large', 'small',
    'medium', 'small', 'medium', 'small', 'large', 'medium',
    'small', 'medium', 'small', 'medium', 'large', 'medium',
];

const TAG_PRESETS = ['Robotics', 'IoT', 'PCB', 'Workshop', 'Community'];
const ALBUM_CATEGORIES = ['Community', 'Robotics', 'IoT', 'PCB', 'Workshop', 'Events'];
const SUBMISSION_FILTERS = ['pending', 'approved', 'rejected', 'all'];

const niceCaption = (filename = '') => filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

const makeClientId = () => (
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `gp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
);

const isValidImageFile = (file) => {
    if (!file) return false;
    const typeValid = file.type ? ALLOWED_TYPES.has(file.type) : ALLOWED_EXT_RE.test(file.name || '');
    return typeValid && file.size <= MAX_FILE_BYTES;
};

const normalizePhoto = (photo = {}) => {
    const rawZoom = Number(photo.zoom);
    const zoom = Number.isFinite(rawZoom) ? Math.max(1, Math.min(3, rawZoom)) : 1;
    const rawPosX = Number(photo.position_x);
    const rawPosY = Number(photo.position_y);
    const position_x = Number.isFinite(rawPosX) ? Math.max(0, Math.min(100, rawPosX)) : 50;
    const position_y = Number.isFinite(rawPosY) ? Math.max(0, Math.min(100, rawPosY)) : 50;
    const products = Array.isArray(photo.products) ? photo.products.slice(0, MAX_LINKED_PRODUCTS) : [];
    const product_ids = Array.isArray(photo.product_ids)
        ? photo.product_ids.slice(0, MAX_LINKED_PRODUCTS)
        : products.map((item) => item.id).filter(Boolean).slice(0, MAX_LINKED_PRODUCTS);

    return {
        id: photo.id || makeClientId(),
        url: photo.url || '',
        caption: photo.caption || '',
        filename: photo.filename || '',
        size: photo.size || 'medium',
        fit: photo.fit || 'contain',
        zoom,
        position_x,
        position_y,
        tag: photo.tag || '',
        maker_name: photo.maker_name || '',
        product_ids,
        products,
        file: photo.file || null,
        local: Boolean(photo.local || photo.file),
    };
};

const getPhotoFramingStyle = (photo) => {
    const zoom = Math.max(1, Math.min(3, Number(photo?.zoom) || 1));
    const posX = Math.max(0, Math.min(100, Number(photo?.position_x ?? 50)));
    const posY = Math.max(0, Math.min(100, Number(photo?.position_y ?? 50)));
    const tx = Number(((50 - posX) * (zoom - 1)).toFixed(2));
    const ty = Number(((50 - posY) * (zoom - 1)).toFixed(2));
    return {
        objectFit: photo?.fit || 'contain',
        objectPosition: `${posX}% ${posY}%`,
        transform: `translate(${tx}%, ${ty}%) scale(${zoom})`,
    };
};

const formatDateLabel = (value) => {
    if (!value) return '';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const GalleryManager = () => {
    const fileRef = useRef(null);
    const replaceFileRef = useRef(null);
    const replaceTargetIdRef = useRef(null);
    const blobUrlsRef = useRef(new Set());
    const pointerOrigin = useRef(null);
    const resizeOrigin = useRef(null);

    const [activeTab, setActiveTab] = useState('editor');
    const [sessions, setSessions] = useState([]);
    const [activeSessionId, setActiveSessionId] = useState(1);
    const [title, setTitle] = useState('Capture the moment');
    const [subtitle, setSubtitle] = useState('The people, projects and little things that make our community.');
    const [category, setCategory] = useState('Community');
    const [isPublished, setIsPublished] = useState(true);
    const [photos, setPhotos] = useState([]);
    const [selectedPhotos, setSelectedPhotos] = useState(() => new Set());
    const [isDirty, setIsDirty] = useState(false);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploadProgress, setUploadProgress] = useState('');
    const [draggedIndex, setDraggedIndex] = useState(null);
    const [dragOverIndex, setDragOverIndex] = useState(null);
    const [isFileDragActive, setIsFileDragActive] = useState(false);

    const [isPreviewOpen, setIsPreviewOpen] = useState(false);
    const [adjustingPhotoId, setAdjustingPhotoId] = useState(null);

    // Album creator state
    const [showAlbumCreator, setShowAlbumCreator] = useState(false);
    const [creatingAlbum, setCreatingAlbum] = useState(false);
    const [newAlbumForm, setNewAlbumForm] = useState({
        title: '',
        subtitle: '',
        category: 'Community',
        is_published: false,
    });

    // Product tagging search state inside adjust modal
    const [productQuery, setProductQuery] = useState('');
    const [productResults, setProductResults] = useState([]);
    const [searchingProducts, setSearchingProducts] = useState(false);

    // Community submissions moderation state
    const [submissionFilter, setSubmissionFilter] = useState('pending');
    const [submissions, setSubmissions] = useState([]);
    const [submissionCounts, setSubmissionCounts] = useState({ pending: 0, approved: 0, rejected: 0, all: 0 });
    const [loadingSubmissions, setLoadingSubmissions] = useState(false);
    const [processingSubId, setProcessingSubId] = useState(null);
    const [approveTargetSessionId, setApproveTargetSessionId] = useState(1);

    const adjustingIndex = useMemo(
        () => (adjustingPhotoId ? photos.findIndex((photo) => photo.id === adjustingPhotoId) : -1),
        [adjustingPhotoId, photos]
    );
    const adjustingPhoto = adjustingIndex >= 0 ? photos[adjustingIndex] : null;
    const activeSessionSummary = useMemo(
        () => sessions.find((item) => item.id === activeSessionId) || null,
        [sessions, activeSessionId]
    );

    const revokeBlobUrl = useCallback((url) => {
        if (url && typeof url === 'string' && url.startsWith('blob:') && blobUrlsRef.current.has(url)) {
            URL.revokeObjectURL(url);
            blobUrlsRef.current.delete(url);
        }
    }, []);

    const revokeAllBlobUrls = useCallback(() => {
        blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
        blobUrlsRef.current.clear();
    }, []);

    const applyLoadedSession = useCallback((sessionData, allSessions) => {
        if (Array.isArray(allSessions)) {
            setSessions(allSessions);
        }
        if (sessionData) {
            setActiveSessionId(sessionData.id);
            setApproveTargetSessionId(sessionData.id);
            setTitle(sessionData.title || 'Capture the moment');
            setSubtitle(sessionData.subtitle || '');
            setCategory(sessionData.category || 'Community');
            setIsPublished(Boolean(sessionData.is_published));
            setPhotos((sessionData.photos || []).map(normalizePhoto));
        } else {
            setActiveSessionId(1);
            setApproveTargetSessionId(1);
            setTitle('Capture the moment');
            setSubtitle('');
            setCategory('Community');
            setIsPublished(true);
            setPhotos([]);
        }
        setSelectedPhotos(new Set());
        setAdjustingPhotoId(null);
        setIsDirty(false);
    }, []);

    const loadSession = useCallback(async (sessionId = null, { confirmUnsaved = false } = {}) => {
        if (confirmUnsaved && isDirty) {
            if (!window.confirm('You have unsaved changes in this album. Switch anyway and discard unsaved edits?')) {
                return;
            }
        }
        setLoading(true);
        try {
            const params = sessionId ? { session_id: sessionId } : undefined;
            const { data } = await client.get('/admin/gallery', { params });
            revokeAllBlobUrls();
            applyLoadedSession(data?.session || null, data?.sessions || []);
        } catch (error) {
            console.error('Could not load saved gallery:', error);
            toast.error(error.response?.data?.detail || 'Could not load gallery settings');
        } finally {
            setLoading(false);
        }
    }, [applyLoadedSession, isDirty, revokeAllBlobUrls]);

    const fetchSubmissions = useCallback(async (status = submissionFilter) => {
        setLoadingSubmissions(true);
        try {
            const { data } = await client.get('/admin/gallery/submissions', {
                params: { status },
            });
            setSubmissions(Array.isArray(data?.submissions) ? data.submissions : []);
            if (data?.counts) {
                setSubmissionCounts(data.counts);
            }
        } catch (error) {
            console.error('Could not load community submissions:', error);
            toast.error(error.response?.data?.detail || 'Could not load community submissions');
        } finally {
            setLoadingSubmissions(false);
        }
    }, [submissionFilter]);

    useEffect(() => {
        let alive = true;
        const urls = blobUrlsRef.current;
        client.get('/admin/gallery')
            .then(({ data }) => {
                if (!alive) return;
                applyLoadedSession(data?.session || null, data?.sessions || []);
            })
            .catch((error) => {
                console.error('Could not load saved gallery:', error);
                toast.error(error.response?.data?.detail || 'Could not load gallery settings');
            })
            .finally(() => {
                if (alive) setLoading(false);
            });
        return () => {
            alive = false;
            urls.forEach((url) => URL.revokeObjectURL(url));
            urls.clear();
        };
    }, [applyLoadedSession]);

    useEffect(() => {
        fetchSubmissions(submissionFilter);
    }, [fetchSubmissions, submissionFilter]);

    // Warn before leaving page with unsaved edits
    useEffect(() => {
        if (!isDirty) return undefined;
        const handleBeforeUnload = (event) => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty]);

    // Lock body scroll & support Escape key on open modals
    useEffect(() => {
        const hasModal = isPreviewOpen || adjustingPhotoId !== null;
        if (!hasModal) return undefined;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const handleKeyDown = (event) => {
            if (event.key !== 'Escape') return;
            if (adjustingPhotoId !== null) {
                setAdjustingPhotoId(null);
                pointerOrigin.current = null;
                resizeOrigin.current = null;
            } else if (isPreviewOpen) {
                setIsPreviewOpen(false);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [adjustingPhotoId, isPreviewOpen]);

    // Debounced product search for tagging parts inside adjust modal
    useEffect(() => {
        if (adjustingPhotoId === null) return undefined;
        const trimmed = productQuery.trim();
        if (!trimmed) {
            setProductResults([]);
            setSearchingProducts(false);
            return undefined;
        }
        setSearchingProducts(true);
        const timer = setTimeout(async () => {
            try {
                const { data } = await client.get('/products/search', { params: { q: trimmed } });
                setProductResults(Array.isArray(data) ? data : []);
            } catch (error) {
                console.error('Product search failed:', error);
                setProductResults([]);
            } finally {
                setSearchingProducts(false);
            }
        }, 240);
        return () => clearTimeout(timer);
    }, [adjustingPhotoId, productQuery]);

    const addPhotoFiles = (fileList) => {
        const incoming = Array.from(fileList || []);
        if (!incoming.length) return;

        const openSlots = PHOTO_COUNT - photos.length;
        if (openSlots <= 0) {
            toast.error(`This album already has ${PHOTO_COUNT} photos. Delete or replace a tile first.`);
            return;
        }

        const invalidFiles = [];
        const validFiles = [];
        incoming.forEach((file) => {
            if (isValidImageFile(file)) validFiles.push(file);
            else invalidFiles.push(file.name);
        });

        if (invalidFiles.length) {
            toast.error(`${invalidFiles[0]}: use JPG, PNG, WEBP or GIF under 5 MB.`);
        }
        if (!validFiles.length) return;

        const accepted = validFiles.slice(0, openSlots);
        if (validFiles.length > openSlots) {
            toast.error(`Only ${openSlots} open slot${openSlots === 1 ? '' : 's'} remaining (max ${PHOTO_COUNT}). Added the first ${openSlots}.`);
        }

        const startIndex = photos.length;
        const addedItems = accepted.map((file, offset) => {
            const objectUrl = URL.createObjectURL(file);
            blobUrlsRef.current.add(objectUrl);
            const slotIndex = startIndex + offset;
            return normalizePhoto({
                id: makeClientId(),
                url: objectUrl,
                file,
                local: true,
                filename: file.name,
                caption: niceCaption(file.name),
                size: DEFAULT_SIZES[slotIndex % DEFAULT_SIZES.length],
                fit: 'contain',
                zoom: 1,
                position_x: 50,
                position_y: 50,
            });
        });

        setPhotos((current) => [...current, ...addedItems]);
        setIsDirty(true);
    };

    const handleAddFilesInput = (event) => {
        const { files } = event.target;
        addPhotoFiles(files);
        event.target.value = '';
    };

    const triggerReplacePhoto = (photoId) => {
        replaceTargetIdRef.current = photoId;
        replaceFileRef.current?.click();
    };

    const handleReplaceFileInput = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        const targetId = replaceTargetIdRef.current;
        replaceTargetIdRef.current = null;
        if (!file || !targetId) return;

        if (!isValidImageFile(file)) {
            toast.error(`${file.name}: use JPG, PNG, WEBP or GIF under 5 MB.`);
            return;
        }

        const nextUrl = URL.createObjectURL(file);
        blobUrlsRef.current.add(nextUrl);

        setPhotos((current) => current.map((photo) => {
            if (photo.id !== targetId) return photo;
            if (photo.local) revokeBlobUrl(photo.url);
            return {
                ...photo,
                url: nextUrl,
                file,
                local: true,
                filename: file.name,
                caption: photo.caption || niceCaption(file.name),
                zoom: 1,
                position_x: 50,
                position_y: 50,
            };
        }));
        setIsDirty(true);
        toast.success('Photo replaced in draft. Save changes to upload.');
    };

    const handleExternalFileDragOver = (event) => {
        if (draggedIndex !== null) return;
        const types = Array.from(event.dataTransfer?.types || []);
        if (!types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setIsFileDragActive(true);
    };

    const handleExternalFileDragLeave = (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            setIsFileDragActive(false);
        }
    };

    const handleExternalFileDrop = (event) => {
        const files = event.dataTransfer?.files;
        if (!files || !files.length) return;
        event.preventDefault();
        event.stopPropagation();
        setIsFileDragActive(false);
        setDraggedIndex(null);
        setDragOverIndex(null);
        addPhotoFiles(files);
    };

    const movePhoto = (from, to) => {
        if (from === null || from === to || to < 0 || to >= photos.length) return;
        const nextPhotos = [...photos];
        [nextPhotos[from], nextPhotos[to]] = [nextPhotos[to], nextPhotos[from]];
        setPhotos(nextPhotos);
        setIsDirty(true);
    };

    const updatePhotoById = (photoId, updates) => {
        setPhotos((current) => current.map((photo) => (photo.id === photoId ? { ...photo, ...updates } : photo)));
        setIsDirty(true);
    };

    const setPhotoSize = (photoId, size) => {
        updatePhotoById(photoId, { size });
    };

    const autoBalanceLayout = () => {
        if (!photos.length) return;
        setPhotos((current) => current.map((photo, index) => ({
            ...photo,
            size: DEFAULT_SIZES[index % DEFAULT_SIZES.length],
        })));
        setIsDirty(true);
        toast.success('Applied balanced Bento layout sizes.');
    };

    const togglePhotoSelection = (photoId) => {
        setSelectedPhotos((current) => {
            const next = new Set(current);
            if (next.has(photoId)) next.delete(photoId);
            else next.add(photoId);
            return next;
        });
    };

    const toggleSelectAll = () => {
        const allSelected = photos.length > 0 && photos.every((photo) => selectedPhotos.has(photo.id));
        setSelectedPhotos(allSelected ? new Set() : new Set(photos.map((photo) => photo.id)));
    };

    const closePhotoEditor = () => {
        setAdjustingPhotoId(null);
        setProductQuery('');
        setProductResults([]);
        pointerOrigin.current = null;
        resizeOrigin.current = null;
    };

    const openPhotoEditor = (photoId) => {
        setProductQuery('');
        setProductResults([]);
        setAdjustingPhotoId(photoId);
    };

    const serializePhotosPayload = (list) => list.map((photo) => ({
        id: photo.id,
        url: photo.url,
        caption: (photo.caption || '').trim(),
        size: photo.size || 'medium',
        fit: photo.fit || 'contain',
        zoom: Math.max(1, Math.min(3, Number(photo.zoom) || 1)),
        position_x: Math.max(0, Math.min(100, Number(photo.position_x ?? 50))),
        position_y: Math.max(0, Math.min(100, Number(photo.position_y ?? 50))),
        tag: (photo.tag || '').trim(),
        maker_name: (photo.maker_name || '').trim(),
        product_ids: Array.isArray(photo.product_ids) ? photo.product_ids.slice(0, MAX_LINKED_PRODUCTS) : [],
    }));

    const deleteSelectedPhotos = async () => {
        const toRemove = photos.filter((photo) => selectedPhotos.has(photo.id));
        if (!toRemove.length) return;
        const count = toRemove.length;
        if (!window.confirm(`Remove ${count} selected photo${count === 1 ? '' : 's'} from this album?`)) return;

        const nextPhotos = photos.filter((photo) => !selectedPhotos.has(photo.id));
        const hasPendingUploads = photos.some((photo) => Boolean(photo.file));

        toRemove.forEach((photo) => {
            if (photo.local) revokeBlobUrl(photo.url);
        });
        if (adjustingPhotoId && selectedPhotos.has(adjustingPhotoId)) {
            closePhotoEditor();
        }

        if (isDirty || hasPendingUploads) {
            setPhotos(nextPhotos);
            setSelectedPhotos(new Set());
            setIsDirty(true);
            toast.success(`${count} photo${count === 1 ? '' : 's'} removed from draft. Save changes to apply.`);
            return;
        }

        setSaving(true);
        setUploadProgress('Removing selected photos…');
        try {
            const { data } = await client.put('/admin/gallery', {
                session_id: activeSessionId,
                title: title.trim() || 'Capture the moment',
                subtitle: subtitle.trim(),
                category: (category || 'Community').trim() || 'Community',
                is_published: isPublished,
                photos: serializePhotosPayload(nextPhotos),
            });
            applyLoadedSession(data?.session || null, data?.sessions);
            toast.success(`${count} photo${count === 1 ? '' : 's'} deleted from the album.`);
        } catch (error) {
            console.error('Gallery photo deletion failed:', error);
            toast.error(error.response?.data?.detail || error.message || 'Could not delete the selected photos');
        } finally {
            setSaving(false);
            setUploadProgress('');
        }
    };

    const startPhotoPan = (event) => {
        if (event.button !== 0 || !adjustingPhoto) return;
        if (event.target.closest('.gallery-adjust-resize-handle')) return;
        const frame = event.currentTarget;
        frame.setPointerCapture(event.pointerId);
        pointerOrigin.current = {
            pointerId: event.pointerId,
            clientX: event.clientX,
            clientY: event.clientY,
            width: Math.max(1, frame.clientWidth),
            height: Math.max(1, frame.clientHeight),
            positionX: adjustingPhoto.position_x ?? 50,
            positionY: adjustingPhoto.position_y ?? 50,
            zoom: Math.max(1, Math.min(3, Number(adjustingPhoto.zoom) || 1)),
        };
    };

    const movePhotoPan = (event) => {
        const origin = pointerOrigin.current;
        if (resizeOrigin.current || !origin || origin.pointerId !== event.pointerId || !adjustingPhoto) return;
        const panScale = origin.zoom > 1.001 ? origin.zoom - 1 : 1;
        const deltaX = (((event.clientX - origin.clientX) / origin.width) * 100) / panScale;
        const deltaY = (((event.clientY - origin.clientY) / origin.height) * 100) / panScale;
        const position_x = Math.max(0, Math.min(100, Number((origin.positionX - deltaX).toFixed(2))));
        const position_y = Math.max(0, Math.min(100, Number((origin.positionY - deltaY).toFixed(2))));
        updatePhotoById(adjustingPhoto.id, { position_x, position_y });
    };

    const startPhotoResize = (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!adjustingPhoto) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        resizeOrigin.current = {
            pointerId: event.pointerId,
            clientX: event.clientX,
            clientY: event.clientY,
            zoom: adjustingPhoto.zoom || 1,
        };
    };

    const movePhotoResize = (event) => {
        const origin = resizeOrigin.current;
        if (!origin || origin.pointerId !== event.pointerId || !adjustingPhoto) return;
        const change = ((event.clientX - origin.clientX) + (event.clientY - origin.clientY)) / 220;
        const zoom = Math.max(1, Math.min(3, Number((origin.zoom + change).toFixed(2))));
        updatePhotoById(adjustingPhoto.id, { zoom });
    };

    const toggleProductOnPhoto = (photoId, product) => {
        setPhotos((current) => current.map((photo) => {
            if (photo.id !== photoId) return photo;
            const currentIds = Array.isArray(photo.product_ids) ? photo.product_ids : [];
            const currentProducts = Array.isArray(photo.products) ? photo.products : [];
            if (currentIds.includes(product.id)) {
                return {
                    ...photo,
                    product_ids: currentIds.filter((id) => id !== product.id),
                    products: currentProducts.filter((item) => item.id !== product.id),
                };
            }
            if (currentIds.length >= MAX_LINKED_PRODUCTS) {
                toast.error(`You can tag up to ${MAX_LINKED_PRODUCTS} products per photo.`);
                return photo;
            }
            const compactProduct = {
                id: product.id,
                title: product.title,
                slug: product.slug,
                price: product.price,
                image: product.image || (Array.isArray(product.images) ? product.images[0] : null),
            };
            return {
                ...photo,
                product_ids: [...currentIds, product.id],
                products: [...currentProducts.filter((item) => item.id !== product.id), compactProduct],
            };
        }));
        setIsDirty(true);
    };

    const removeProductFromPhoto = (photoId, productId) => {
        setPhotos((current) => current.map((photo) => {
            if (photo.id !== photoId) return photo;
            return {
                ...photo,
                product_ids: (photo.product_ids || []).filter((id) => id !== productId),
                products: (photo.products || []).filter((item) => item.id !== productId),
            };
        }));
        setIsDirty(true);
    };

    const saveGallery = async (event) => {
        event.preventDefault();
        if (!title.trim()) return toast.error('Add a title for the gallery album.');
        if (photos.length > PHOTO_COUNT) return toast.error(`An album can contain up to ${PHOTO_COUNT} photos.`);

        setSaving(true);
        try {
            const pending = photos.filter((photo) => Boolean(photo.file));
            const uploadedUrlsById = new Map();
            const failures = [];

            if (pending.length) {
                let nextIndex = 0;
                const workerCount = Math.min(3, pending.length);
                const workers = Array.from({ length: workerCount }, async () => {
                    while (nextIndex < pending.length) {
                        const idx = nextIndex++;
                        const target = pending[idx];
                        setUploadProgress(`Uploading photo ${idx + 1} of ${pending.length}…`);
                        const body = new FormData();
                        body.append('file', target.file);
                        try {
                            const response = await client.post('/upload?folder=tronix365_gallery', body, {
                                headers: { 'Content-Type': 'multipart/form-data' },
                            });
                            if (!response.data?.url) throw new Error('Upload returned no image URL');
                            uploadedUrlsById.set(target.id, response.data.url);
                        } catch (error) {
                            failures.push(`${target.filename || 'photo'}: ${error.response?.data?.detail || error.message}`);
                        }
                    }
                });
                await Promise.all(workers);
            }

            // Persist any already-succeeded uploads in state so a partial retry doesn't re-upload them
            const resolvedPhotos = photos.map((photo) => {
                const uploadedUrl = uploadedUrlsById.get(photo.id);
                if (!uploadedUrl) return photo;
                if (photo.local) revokeBlobUrl(photo.url);
                return {
                    ...photo,
                    url: uploadedUrl,
                    file: null,
                    local: false,
                };
            });

            if (uploadedUrlsById.size > 0) {
                setPhotos(resolvedPhotos);
            }

            if (failures.length) {
                throw new Error(`Could not upload ${failures.length} photo${failures.length > 1 ? 's' : ''}. ${failures[0]}`);
            }

            setUploadProgress(isPublished ? 'Publishing album…' : 'Saving draft…');
            const { data } = await client.put('/admin/gallery', {
                session_id: activeSessionId,
                title: title.trim(),
                subtitle: subtitle.trim(),
                category: (category || 'Community').trim() || 'Community',
                is_published: isPublished,
                photos: serializePhotosPayload(resolvedPhotos),
            });

            applyLoadedSession(data?.session || null, data?.sessions);
            const savedCount = (data?.session?.photos || resolvedPhotos).length;
            toast.success(
                isPublished
                    ? `Album published with ${savedCount} photo${savedCount === 1 ? '' : 's'}.`
                    : `Draft saved with ${savedCount} photo${savedCount === 1 ? '' : 's'}.`
            );
        } catch (error) {
            console.error('Gallery save failed:', error);
            toast.error(error.response?.data?.detail || error.message || 'Could not save the gallery');
        } finally {
            setSaving(false);
            setUploadProgress('');
        }
    };

    const handleCreateAlbum = async () => {
        if (!newAlbumForm.title.trim()) {
            toast.error('Enter an album title.');
            return;
        }
        if (isDirty && !window.confirm('You have unsaved changes in the current album. Create and switch to the new album?')) {
            return;
        }
        setCreatingAlbum(true);
        try {
            const { data } = await client.post('/admin/gallery/sessions', {
                title: newAlbumForm.title.trim(),
                subtitle: newAlbumForm.subtitle.trim(),
                category: newAlbumForm.category || 'Community',
                is_published: Boolean(newAlbumForm.is_published),
            });
            revokeAllBlobUrls();
            applyLoadedSession(data?.session || null, data?.sessions || []);
            setNewAlbumForm({ title: '', subtitle: '', category: 'Community', is_published: false });
            setShowAlbumCreator(false);
            toast.success(`Created album "${data?.session?.title || 'New Album'}".`);
        } catch (error) {
            console.error('Album creation failed:', error);
            toast.error(error.response?.data?.detail || 'Could not create album');
        } finally {
            setCreatingAlbum(false);
        }
    };

    const handleDeleteAlbum = async () => {
        if (activeSessionId === 1) return;
        const albumName = activeSessionSummary?.title || title || `Album #${activeSessionId}`;
        if (!window.confirm(`Delete "${albumName}"? This permanently removes the album and cleans up unreferenced photos.`)) {
            return;
        }
        setSaving(true);
        setUploadProgress('Deleting album…');
        try {
            const { data } = await client.delete(`/admin/gallery/sessions/${activeSessionId}`);
            toast.success(data?.message || 'Gallery album deleted.');
            revokeAllBlobUrls();
            setIsDirty(false);
            const fallbackId = data?.sessions?.[0]?.id || 1;
            const res = await client.get('/admin/gallery', { params: { session_id: fallbackId } });
            applyLoadedSession(res.data?.session || null, res.data?.sessions || data?.sessions || []);
        } catch (error) {
            console.error('Album deletion failed:', error);
            toast.error(error.response?.data?.detail || 'Could not delete album');
        } finally {
            setSaving(false);
            setUploadProgress('');
        }
    };

    const handleApproveSubmission = async (sub) => {
        setProcessingSubId(sub.id);
        const targetId = approveTargetSessionId || sub.session_id || activeSessionId || 1;
        try {
            const { data } = await client.post(`/admin/gallery/submissions/${sub.id}/approve`, {
                session_id: targetId,
                add_to_session: true,
            });
            toast.success(data?.message || 'Submission approved.');
            if (data?.added_to_session && data?.session && data.session.id === activeSessionId) {
                if (!isDirty) {
                    setPhotos((data.session.photos || []).map(normalizePhoto));
                } else {
                    const added = (data.session.photos || []).find(
                        (item) => item.id === `sub_${sub.id}` || item.url === sub.url
                    );
                    if (added) {
                        setPhotos((current) => {
                            if (current.length >= PHOTO_COUNT || current.some((p) => p.id === added.id || p.url === added.url)) {
                                return current;
                            }
                            return [...current, normalizePhoto(added)];
                        });
                    }
                }
            }
            if (data?.session) {
                setSessions((current) => current.map((s) => (
                    s.id === data.session.id
                        ? { ...s, photo_count: (data.session.photos || []).length, updated_at: data.session.updated_at }
                        : s
                )));
            }
            await fetchSubmissions(submissionFilter);
        } catch (error) {
            console.error('Submission approval failed:', error);
            toast.error(error.response?.data?.detail || 'Could not approve submission');
        } finally {
            setProcessingSubId(null);
        }
    };

    const handleRejectSubmission = async (sub) => {
        const note = window.prompt('Optional moderation note for this rejection (leave blank to skip):', '');
        if (note === null) return;
        setProcessingSubId(sub.id);
        try {
            const { data } = await client.post(`/admin/gallery/submissions/${sub.id}/reject`, {
                admin_note: note.trim() || null,
            });
            toast.success(data?.message || 'Submission rejected.');
            await fetchSubmissions(submissionFilter);
        } catch (error) {
            console.error('Submission rejection failed:', error);
            toast.error(error.response?.data?.detail || 'Could not reject submission');
        } finally {
            setProcessingSubId(null);
        }
    };

    if (loading) {
        return (
            <div className="gallery-manager-root">
                <div className="p-8 text-center text-slate-300">Loading gallery studio…</div>
            </div>
        );
    }

    return (
        <div className="gallery-manager-root">
            <header className="gallery-manager-header">
                <div>
                    <div className="gallery-manager-eyebrow">
                        <Images size={16} />
                        <span>Community gallery studio</span>
                    </div>
                    <h2>Curate albums, framing &amp; maker builds</h2>
                    <p>
                        Add up to {PHOTO_COUNT} photos per album, drag tiles to reorder, tag Tronix365 hardware parts, and moderate community submissions.
                    </p>
                </div>
                <div className="gallery-manager-header-actions">
                    <Link to="/gallery" target="_blank" rel="noopener noreferrer" className="gallery-manager-live-link">
                        <ExternalLink size={15} />
                        <span>View live gallery</span>
                    </Link>
                    <button type="button" onClick={() => setIsPreviewOpen(true)} className="gallery-manager-preview-btn">
                        <Eye size={15} />
                        <span>Preview layout</span>
                    </button>
                </div>
            </header>

            <div className="gallery-manager-tabs" role="tablist" aria-label="Gallery management sections">
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'editor'}
                    className={`gallery-manager-tab${activeTab === 'editor' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('editor')}
                >
                    <LayoutGrid size={15} />
                    <span>Album Editor</span>
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'submissions'}
                    className={`gallery-manager-tab${activeTab === 'submissions' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('submissions')}
                >
                    <UploadCloud size={15} />
                    <span>Community Submissions</span>
                    {submissionCounts.pending > 0 && (
                        <span className="gallery-manager-tab-badge">{submissionCounts.pending}</span>
                    )}
                </button>
            </div>

            {activeTab === 'editor' ? (
                <>
                    <div className="gallery-sessions-bar" aria-label="Gallery albums">
                        <div className="gallery-sessions-list">
                            {sessions.length > 0 ? sessions.map((sessionItem) => (
                                <button
                                    key={sessionItem.id}
                                    type="button"
                                    aria-pressed={sessionItem.id === activeSessionId}
                                    className={`gallery-session-pill${sessionItem.id === activeSessionId ? ' is-active' : ''}`}
                                    onClick={() => {
                                        if (sessionItem.id !== activeSessionId) {
                                            loadSession(sessionItem.id, { confirmUnsaved: true });
                                        }
                                    }}
                                >
                                    <span>{sessionItem.title}</span>
                                    <span className="text-xs opacity-75">({sessionItem.photo_count ?? 0})</span>
                                    {!sessionItem.is_published && (
                                        <span className="text-[10px] uppercase tracking-wider text-amber-300">Draft</span>
                                    )}
                                </button>
                            )) : (
                                <button type="button" className="gallery-session-pill is-active" aria-pressed="true">
                                    <span>{title || 'Capture the moment'}</span>
                                </button>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                className="gallery-session-new-btn"
                                onClick={() => setShowAlbumCreator((open) => !open)}
                            >
                                <Plus size={15} />
                                <span>New Album</span>
                            </button>
                            {activeSessionId !== 1 && (
                                <button
                                    type="button"
                                    className="gallery-session-delete-btn"
                                    disabled={saving}
                                    onClick={handleDeleteAlbum}
                                >
                                    <Trash2 size={14} />
                                    <span>Delete Album</span>
                                </button>
                            )}
                        </div>
                    </div>

                    {showAlbumCreator && (
                        <div className="gallery-session-creator" role="region" aria-label="Create new gallery album">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="flex items-center gap-2 text-base">
                                    <FolderPlus size={16} className="text-cyan-300" />
                                    <span>Create a new gallery album</span>
                                </h3>
                                <button
                                    type="button"
                                    onClick={() => setShowAlbumCreator(false)}
                                    className="text-slate-400 hover:text-white"
                                    aria-label="Close new album creator"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                            <div className="gallery-manager-meta-card" style={{ padding: 0, border: 0, background: 'transparent' }}>
                                <label className="gallery-manager-field">
                                    Album title
                                    <input
                                        className="gallery-manager-input"
                                        maxLength={160}
                                        value={newAlbumForm.title}
                                        onChange={(e) => setNewAlbumForm((prev) => ({ ...prev, title: e.target.value }))}
                                        placeholder="e.g. Robotics Expo 2026"
                                    />
                                </label>
                                <label className="gallery-manager-field">
                                    Subtitle
                                    <input
                                        className="gallery-manager-input"
                                        maxLength={240}
                                        value={newAlbumForm.subtitle}
                                        onChange={(e) => setNewAlbumForm((prev) => ({ ...prev, subtitle: e.target.value }))}
                                        placeholder="Highlights from maker booths and demos"
                                    />
                                </label>
                                <label className="gallery-manager-field">
                                    Category
                                    <select
                                        className="gallery-adjust-select"
                                        value={newAlbumForm.category}
                                        onChange={(e) => setNewAlbumForm((prev) => ({ ...prev, category: e.target.value }))}
                                    >
                                        {ALBUM_CATEGORIES.map((cat) => (
                                            <option key={cat} value={cat}>{cat}</option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                            <div className="gallery-session-creator-actions">
                                <label className="mr-auto flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                                    <input
                                        type="checkbox"
                                        checked={newAlbumForm.is_published}
                                        onChange={(e) => setNewAlbumForm((prev) => ({ ...prev, is_published: e.target.checked }))}
                                    />
                                    Publish immediately
                                </label>
                                <button
                                    type="button"
                                    className="gallery-manager-preview-btn"
                                    onClick={() => setShowAlbumCreator(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    className="gallery-manager-add-btn"
                                    disabled={creatingAlbum}
                                    onClick={handleCreateAlbum}
                                >
                                    {creatingAlbum ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={15} />}
                                    <span>{creatingAlbum ? 'Creating…' : 'Create Album'}</span>
                                </button>
                            </div>
                        </div>
                    )}

                    <form onSubmit={saveGallery} className="grid gap-5">
                        <div className="gallery-status-bar">
                            <span className={`gallery-status-badge ${isPublished ? 'is-published' : 'is-draft'}`}>
                                {isPublished ? <Eye size={13} /> : <EyeOff size={13} />}
                                {isPublished ? 'Published' : 'Draft'}
                            </span>
                            {isDirty && (
                                <span className="gallery-dirty-badge">Unsaved changes</span>
                            )}
                            <button
                                type="button"
                                className={`gallery-publish-toggle ml-auto ${isPublished ? 'is-published' : 'is-draft'}`}
                                onClick={() => {
                                    setIsPublished((prev) => !prev);
                                    setIsDirty(true);
                                }}
                            >
                                {isPublished ? <Eye size={15} /> : <EyeOff size={15} />}
                                <span>{isPublished ? 'Visible on /gallery (switch to Draft)' : 'Hidden Draft (switch to Published)'}</span>
                            </button>
                        </div>

                        <div className="gallery-manager-meta-card">
                            <label className="gallery-manager-field">
                                Album title
                                <input
                                    value={title}
                                    onChange={(event) => {
                                        setTitle(event.target.value);
                                        setIsDirty(true);
                                    }}
                                    maxLength={160}
                                    required
                                    className="gallery-manager-input"
                                    placeholder="Capture the moment"
                                />
                            </label>
                            <label className="gallery-manager-field">
                                Short description
                                <input
                                    value={subtitle}
                                    onChange={(event) => {
                                        setSubtitle(event.target.value);
                                        setIsDirty(true);
                                    }}
                                    maxLength={240}
                                    className="gallery-manager-input"
                                    placeholder="A note about this collection"
                                />
                            </label>
                            <label className="gallery-manager-field">
                                Album category
                                <select
                                    value={category}
                                    onChange={(event) => {
                                        setCategory(event.target.value);
                                        setIsDirty(true);
                                    }}
                                    className="gallery-adjust-select"
                                >
                                    {ALBUM_CATEGORIES.map((cat) => (
                                        <option key={cat} value={cat}>{cat}</option>
                                    ))}
                                </select>
                            </label>
                        </div>

                        <div className="gallery-manager-toolbar">
                            <div className="gallery-manager-toolbar-meta">
                                <h3>
                                    Arrange your collage <span className="text-slate-400">{photos.length}/{PHOTO_COUNT}</span>
                                </h3>
                                <p>
                                    Drop images directly onto the board, drag tiles to reorder, or click a tile to frame &amp; tag parts.
                                </p>
                            </div>
                            <input
                                ref={fileRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                multiple
                                onChange={handleAddFilesInput}
                                className="hidden"
                            />
                            <input
                                ref={replaceFileRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                onChange={handleReplaceFileInput}
                                className="hidden"
                            />
                            <div className="gallery-manager-toolbar-actions">
                                {photos.length > 0 && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={autoBalanceLayout}
                                            disabled={saving}
                                            className="gallery-autobalance-btn"
                                            title="Apply the balanced small/medium/large Bento rhythm across all frames"
                                        >
                                            <LayoutGrid size={15} />
                                            <span>Auto-balance layout</span>
                                        </button>
                                        <label className="gallery-manager-select-all">
                                            <input
                                                type="checkbox"
                                                checked={photos.every((photo) => selectedPhotos.has(photo.id))}
                                                onChange={toggleSelectAll}
                                                aria-label="Select all gallery photos"
                                            />
                                            Select all
                                        </label>
                                        {selectedPhotos.size > 0 && (
                                            <button
                                                type="button"
                                                onClick={deleteSelectedPhotos}
                                                disabled={saving}
                                                className="gallery-manager-delete-selected"
                                            >
                                                <Trash2 size={15} />
                                                {saving ? 'Deleting…' : `Delete (${selectedPhotos.size})`}
                                            </button>
                                        )}
                                    </>
                                )}
                                <button
                                    type="button"
                                    onClick={() => fileRef.current?.click()}
                                    disabled={saving || photos.length >= PHOTO_COUNT}
                                    className="gallery-manager-add-btn"
                                >
                                    <UploadCloud size={17} />
                                    <span>
                                        {photos.length >= PHOTO_COUNT
                                            ? 'Album full (18/18)'
                                            : `Add photos (${PHOTO_COUNT - photos.length} open)`}
                                    </span>
                                </button>
                            </div>
                        </div>

                        {photos.length > 0 ? (
                            <>
                                <div
                                    className={`gallery-manager-grid${isFileDragActive ? ' is-drag-active' : ''}`}
                                    onDragOver={handleExternalFileDragOver}
                                    onDragLeave={handleExternalFileDragLeave}
                                    onDrop={handleExternalFileDrop}
                                >
                                    {photos.map((photo, index) => {
                                        const linkedCount = photo.products?.length || photo.product_ids?.length || 0;
                                        return (
                                            <article
                                                key={photo.id}
                                                className={`gallery-manager-tile${draggedIndex === index ? ' is-dragging' : ''}${dragOverIndex === index ? ' is-drop-target' : ''}`}
                                                data-size={photo.size || 'medium'}
                                                draggable={!saving}
                                                onDragStart={(event) => {
                                                    if (event.target.closest('button, input, label')) {
                                                        event.preventDefault();
                                                        return;
                                                    }
                                                    event.dataTransfer.effectAllowed = 'move';
                                                    event.dataTransfer.setData('text/x-gallery-tile', String(index));
                                                    event.dataTransfer.setData('text/plain', String(index));
                                                    setDraggedIndex(index);
                                                }}
                                                onDragOver={(event) => {
                                                    if (event.dataTransfer?.files?.length || Array.from(event.dataTransfer?.types || []).includes('Files')) {
                                                        return;
                                                    }
                                                    event.preventDefault();
                                                    setDragOverIndex(index);
                                                }}
                                                onDrop={(event) => {
                                                    if (event.dataTransfer?.files?.length) {
                                                        handleExternalFileDrop(event);
                                                        return;
                                                    }
                                                    event.preventDefault();
                                                    const rawIndex = event.dataTransfer.getData('text/x-gallery-tile') || event.dataTransfer.getData('text/plain');
                                                    const from = rawIndex === '' ? draggedIndex : Number(rawIndex);
                                                    movePhoto(Number.isInteger(from) ? from : draggedIndex, index);
                                                    setDraggedIndex(null);
                                                    setDragOverIndex(null);
                                                }}
                                                onDragEnd={() => {
                                                    setDraggedIndex(null);
                                                    setDragOverIndex(null);
                                                }}
                                            >
                                                <label
                                                    className={`gallery-manager-select${selectedPhotos.has(photo.id) ? ' is-selected' : ''}`}
                                                    onClick={(event) => event.stopPropagation()}
                                                    title={`Select photo ${index + 1}`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedPhotos.has(photo.id)}
                                                        onChange={() => togglePhotoSelection(photo.id)}
                                                        aria-label={`Select photo ${index + 1}`}
                                                    />
                                                </label>
                                                <div
                                                    className="gallery-manager-image"
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={() => openPhotoEditor(photo.id)}
                                                    onKeyDown={(event) => {
                                                        if (event.key === 'Enter' || event.key === ' ') {
                                                            event.preventDefault();
                                                            openPhotoEditor(photo.id);
                                                        }
                                                    }}
                                                    aria-label={`Open photo ${index + 1} to frame and edit details`}
                                                    title="Click to adjust framing and metadata"
                                                >
                                                    <img
                                                        src={photo.local ? photo.url : (getGalleryImageUrl(photo.url, { width: 520 }) || FALLBACK_GALLERY_IMAGE)}
                                                        alt={photo.caption || `Photo ${index + 1}`}
                                                        onError={(event) => {
                                                            event.currentTarget.onerror = null;
                                                            event.currentTarget.src = FALLBACK_GALLERY_IMAGE;
                                                        }}
                                                        style={getPhotoFramingStyle(photo)}
                                                    />
                                                    <span className="gallery-manager-number">{String(index + 1).padStart(2, '0')}</span>
                                                    <span className="gallery-manager-grip" aria-hidden="true">
                                                        <GripVertical size={16} />
                                                    </span>
                                                    {(photo.tag || linkedCount > 0 || photo.file) && (
                                                        <span className="gallery-manager-tile-badges">
                                                            {photo.file && <span className="gallery-manager-tile-badge">New</span>}
                                                            {photo.tag && <span className="gallery-manager-tile-badge">{photo.tag}</span>}
                                                            {linkedCount > 0 && (
                                                                <span className="gallery-manager-tile-badge">
                                                                    {linkedCount} part{linkedCount === 1 ? '' : 's'}
                                                                </span>
                                                            )}
                                                        </span>
                                                    )}
                                                    <span className="gallery-manager-open-hint">Edit framing &amp; details</span>
                                                </div>
                                                <div className="gallery-manager-controls">
                                                    <button
                                                        type="button"
                                                        className="gallery-manager-adjust"
                                                        onClick={() => openPhotoEditor(photo.id)}
                                                        title={`Adjust photo ${index + 1}`}
                                                        aria-label={`Adjust photo ${index + 1}`}
                                                    >
                                                        <SlidersHorizontal size={13} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="gallery-manager-replace"
                                                        disabled={saving}
                                                        onClick={() => triggerReplacePhoto(photo.id)}
                                                        title={`Replace photo ${index + 1}`}
                                                        aria-label={`Replace photo ${index + 1}`}
                                                    >
                                                        <RefreshCw size={12} />
                                                    </button>
                                                    <div className="gallery-manager-size-group" role="group" aria-label={`Display size for photo ${index + 1}`}>
                                                        {['small', 'medium', 'large'].map((size) => (
                                                            <button
                                                                key={size}
                                                                type="button"
                                                                aria-pressed={(photo.size || 'medium') === size}
                                                                onClick={() => setPhotoSize(photo.id, size)}
                                                                title={`${size[0].toUpperCase()}${size.slice(1)} display size`}
                                                            >
                                                                {size[0].toUpperCase()}
                                                            </button>
                                                        ))}
                                                    </div>
                                                    <span className="gallery-manager-size-label">{photo.size || 'medium'}</span>
                                                    <div className="gallery-manager-move">
                                                        <button
                                                            type="button"
                                                            disabled={index === 0 || saving}
                                                            onClick={() => movePhoto(index, index - 1)}
                                                            aria-label={`Move photo ${index + 1} earlier`}
                                                        >
                                                            <ArrowUp size={13} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={index === photos.length - 1 || saving}
                                                            onClick={() => movePhoto(index, index + 1)}
                                                            aria-label={`Move photo ${index + 1} later`}
                                                        >
                                                            <ArrowDown size={13} />
                                                        </button>
                                                    </div>
                                                </div>
                                                <p
                                                    className="gallery-manager-filename"
                                                    title={photo.caption || photo.filename || 'Gallery photo'}
                                                >
                                                    {photo.caption || photo.filename || `Moment ${String(index + 1).padStart(2, '0')}`}
                                                    {photo.maker_name ? ` · ${photo.maker_name}` : ''}
                                                </p>
                                            </article>
                                        );
                                    })}
                                </div>

                                {photos.length < PHOTO_COUNT && (
                                    <button
                                        type="button"
                                        onClick={() => fileRef.current?.click()}
                                        onDragOver={handleExternalFileDragOver}
                                        onDragLeave={handleExternalFileDragLeave}
                                        onDrop={handleExternalFileDrop}
                                        className={`gallery-manager-dropzone${isFileDragActive ? ' is-drag-active' : ''}`}
                                        style={{ minHeight: '84px' }}
                                    >
                                        <span className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                                            <UploadCloud size={17} className="text-cyan-300" />
                                            Drop more images here or click to add ({PHOTO_COUNT - photos.length} open slot{PHOTO_COUNT - photos.length === 1 ? '' : 's'})
                                        </span>
                                        <span className="text-xs text-slate-400">JPG, PNG, WEBP or GIF · up to 5 MB per image</span>
                                    </button>
                                )}
                            </>
                        ) : (
                            <button
                                type="button"
                                onClick={() => fileRef.current?.click()}
                                onDragOver={handleExternalFileDragOver}
                                onDragLeave={handleExternalFileDragLeave}
                                onDrop={handleExternalFileDrop}
                                className={`gallery-manager-dropzone${isFileDragActive ? ' is-drag-active' : ''}`}
                            >
                                <span className="mb-1 grid h-12 w-12 place-items-center rounded-full bg-violet-500/15 text-cyan-300">
                                    <UploadCloud size={22} />
                                </span>
                                <span className="font-semibold text-slate-100">
                                    Drag &amp; drop photos here, or click to browse (up to {PHOTO_COUNT})
                                </span>
                                <span className="text-xs text-slate-400">
                                    JPG, PNG, WEBP or GIF · up to 5 MB per image · Add photos anytime without wiping existing ones
                                </span>
                            </button>
                        )}

                        <div className="flex flex-col justify-between gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center">
                            <div className="flex min-h-5 items-center gap-2 text-xs text-slate-300" aria-live="polite">
                                {saving ? (
                                    <>
                                        <LoaderCircle className="animate-spin text-cyan-300" size={15} />
                                        <span>{uploadProgress}</span>
                                    </>
                                ) : (
                                    <>
                                        <CheckCircle2 className="text-emerald-400" size={15} />
                                        <span>
                                            {isDirty ? 'Unsaved changes · ' : ''}
                                            {photos.length} photo{photos.length === 1 ? '' : 's'} in {isPublished ? 'published album' : 'draft album'} (max {PHOTO_COUNT})
                                        </span>
                                    </>
                                )}
                            </div>
                            <button
                                type="submit"
                                disabled={saving || photos.length > PHOTO_COUNT}
                                className="rounded-lg bg-violet-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-violet-950/40 transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                                {saving ? 'Saving album…' : (isPublished ? 'Save & Publish Album' : 'Save Draft')}
                            </button>
                        </div>
                    </form>
                </>
            ) : (
                <section className="gallery-submissions-panel" aria-label="Community photo submissions">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="gallery-submissions-filters" role="group" aria-label="Filter submissions by status">
                            {SUBMISSION_FILTERS.map((statusKey) => (
                                <button
                                    key={statusKey}
                                    type="button"
                                    aria-pressed={submissionFilter === statusKey}
                                    className={`gallery-submissions-filter-btn${submissionFilter === statusKey ? ' is-active' : ''}`}
                                    onClick={() => setSubmissionFilter(statusKey)}
                                >
                                    {statusKey[0].toUpperCase() + statusKey.slice(1)} ({submissionCounts[statusKey] ?? 0})
                                </button>
                            ))}
                        </div>
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                            <span>Approve into album:</span>
                            <select
                                className="gallery-adjust-select"
                                style={{ minHeight: '38px', width: 'auto', minWidth: '180px' }}
                                value={approveTargetSessionId}
                                onChange={(e) => setApproveTargetSessionId(Number(e.target.value))}
                            >
                                {sessions.length > 0 ? sessions.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.title} ({s.photo_count ?? 0}/{PHOTO_COUNT})
                                    </option>
                                )) : (
                                    <option value={1}>Primary Album</option>
                                )}
                            </select>
                        </label>
                    </div>

                    {loadingSubmissions ? (
                        <div className="gallery-submissions-empty">Loading community submissions…</div>
                    ) : submissions.length === 0 ? (
                        <div className="gallery-submissions-empty">
                            No {submissionFilter === 'all' ? '' : `${submissionFilter} `}community submissions right now.
                        </div>
                    ) : (
                        <div className="gallery-submissions-list">
                            {submissions.map((sub) => {
                                const targetAlbumTitle = sessions.find((s) => s.id === sub.session_id)?.title || `Album #${sub.session_id}`;
                                const isBusy = processingSubId === sub.id;
                                return (
                                    <article key={sub.id} className="gallery-submission-card">
                                        <div className="gallery-submission-thumb">
                                            <img
                                                src={getGalleryImageUrl(sub.url, { width: 420 }) || FALLBACK_GALLERY_IMAGE}
                                                alt={sub.caption || 'Community build photo'}
                                                onError={(event) => {
                                                    event.currentTarget.onerror = null;
                                                    event.currentTarget.src = FALLBACK_GALLERY_IMAGE;
                                                }}
                                            />
                                        </div>
                                        <div className="gallery-submission-body">
                                            <div className="gallery-submission-header">
                                                <h4 className="gallery-submission-title">
                                                    {sub.caption || 'Untitled community build'}
                                                </h4>
                                                <span className={`gallery-submission-status is-${sub.status}`}>
                                                    {sub.status}
                                                </span>
                                            </div>
                                            <div className="gallery-submission-meta">
                                                <span>Maker: {sub.maker_name || 'Community Maker'}</span>
                                                <span>Tag: {sub.tag || 'Community'}</span>
                                                <span>Requested album: {targetAlbumTitle}</span>
                                                {sub.created_at && <span>Submitted: {formatDateLabel(sub.created_at)}</span>}
                                            </div>
                                            {sub.project_note && (
                                                <p className="gallery-submission-note">{sub.project_note}</p>
                                            )}
                                            {Array.isArray(sub.products) && sub.products.length > 0 && (
                                                <div className="gallery-adjust-product-chips">
                                                    {sub.products.map((prod) => (
                                                        <span key={prod.id} className="gallery-adjust-product-chip">
                                                            {prod.title}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                            {sub.admin_note && (
                                                <p className="gallery-submission-note text-amber-200">
                                                    Admin note: {sub.admin_note}
                                                </p>
                                            )}
                                            <div className="gallery-submission-actions">
                                                {sub.status !== 'approved' && (
                                                    <button
                                                        type="button"
                                                        className="gallery-submission-approve-btn"
                                                        disabled={isBusy}
                                                        onClick={() => handleApproveSubmission(sub)}
                                                    >
                                                        {isBusy ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}
                                                        <span>Approve &amp; Add to Session</span>
                                                    </button>
                                                )}
                                                {sub.status !== 'rejected' && (
                                                    <button
                                                        type="button"
                                                        className="gallery-submission-reject-btn"
                                                        disabled={isBusy}
                                                        onClick={() => handleRejectSubmission(sub)}
                                                    >
                                                        <X size={15} />
                                                        <span>Reject</span>
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}

            {isPreviewOpen && (
                <div
                    className="gallery-preview-backdrop"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Preview gallery layout"
                    onClick={() => setIsPreviewOpen(false)}
                >
                    <section className="gallery-preview-window" onClick={(event) => event.stopPropagation()}>
                        <div className="gallery-preview-toolbar">
                            <div>
                                <strong>Live gallery preview</strong>
                                <span>Unsaved framing, metadata &amp; layout changes are included</span>
                            </div>
                            <button type="button" onClick={() => setIsPreviewOpen(false)} aria-label="Close preview">
                                <X size={20} />
                            </button>
                        </div>
                        {photos.length ? (
                            <div className="gallery-preview-content">
                                <header className="gallery-heading">
                                    <div>
                                        <p className="gallery-eyebrow">THE PEOPLE. THE PROJECTS. THE LITTLE THINGS.</p>
                                        <h1>{title || 'Capture the moment'}</h1>
                                        {subtitle && <p className="gallery-subtitle">{subtitle}</p>}
                                    </div>
                                    <div className="gallery-count">
                                        <strong>{String(photos.length).padStart(2, '0')}</strong>
                                        <span>moments<br />collected</span>
                                    </div>
                                </header>
                                <section className="gallery-board">
                                    <div className="gallery-grid">
                                        {photos.map((photo, index) => {
                                            const partsCount = photo.products?.length || photo.product_ids?.length || 0;
                                            return (
                                                <button
                                                    key={photo.id}
                                                    type="button"
                                                    className={`gallery-tile gallery-tile--${photo.size || 'medium'}`}
                                                    onClick={() => openPhotoEditor(photo.id)}
                                                    aria-label={`Adjust photo ${index + 1}`}
                                                >
                                                    <span className="gallery-tile-media">
                                                        <img
                                                            className={`gallery-photo--${photo.fit || 'contain'}`}
                                                            src={photo.local ? photo.url : (getGalleryImageUrl(photo.url, { width: 700 }) || FALLBACK_GALLERY_IMAGE)}
                                                            alt={photo.caption || `Gallery photo ${index + 1}`}
                                                            onError={(event) => {
                                                                event.currentTarget.onerror = null;
                                                                event.currentTarget.src = FALLBACK_GALLERY_IMAGE;
                                                            }}
                                                            style={getPhotoFramingStyle(photo)}
                                                        />
                                                    </span>
                                                    {(photo.tag || partsCount > 0) && (
                                                        <span className="gallery-tile-badges">
                                                            {photo.tag && <span className="gallery-tile-tag">{photo.tag}</span>}
                                                            {partsCount > 0 && (
                                                                <span className="gallery-tile-products-chip">
                                                                    {partsCount} part{partsCount === 1 ? '' : 's'}
                                                                </span>
                                                            )}
                                                        </span>
                                                    )}
                                                    <span className="gallery-tile-overlay">
                                                        <span className="gallery-tile-caption">
                                                            {photo.caption || `Moment ${String(index + 1).padStart(2, '0')}`}
                                                        </span>
                                                        {photo.maker_name && (
                                                            <span className="gallery-tile-maker">by {photo.maker_name}</span>
                                                        )}
                                                    </span>
                                                    <span className="gallery-tile-number">{String(index + 1).padStart(2, '0')}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="gallery-board-footer">
                                        <span>Collected with care</span>
                                        <span className="gallery-doodle">✳</span>
                                        <span>Made for remembering</span>
                                    </div>
                                </section>
                            </div>
                        ) : (
                            <div className="gallery-preview-empty">
                                Add photos to preview the collage. Your layout will appear here before you publish.
                            </div>
                        )}
                    </section>
                </div>
            )}

            {adjustingPhoto && (
                <div
                    className="gallery-adjust-backdrop"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Adjust photo ${adjustingIndex + 1}`}
                    onClick={closePhotoEditor}
                >
                    <section className="gallery-adjust-window" onClick={(event) => event.stopPropagation()}>
                        <div className="gallery-adjust-toolbar">
                            <div>
                                <strong>Adjust photo {String(adjustingIndex + 1).padStart(2, '0')}</strong>
                                <span>Drag stage to pan across X/Y when zoomed · Drag corner handle or slider to zoom</span>
                            </div>
                            <div className="gallery-adjust-toolbar-actions">
                                <div className="gallery-adjust-order">
                                    <button
                                        type="button"
                                        disabled={adjustingIndex <= 0}
                                        onClick={() => movePhoto(adjustingIndex, adjustingIndex - 1)}
                                        aria-label="Move photo earlier"
                                    >
                                        <ArrowLeft size={16} />
                                    </button>
                                    <span>{adjustingIndex + 1} / {photos.length}</span>
                                    <button
                                        type="button"
                                        disabled={adjustingIndex >= photos.length - 1}
                                        onClick={() => movePhoto(adjustingIndex, adjustingIndex + 1)}
                                        aria-label="Move photo later"
                                    >
                                        <ArrowRight size={16} />
                                    </button>
                                </div>
                                <button type="button" onClick={closePhotoEditor} aria-label="Close photo adjustment">
                                    <X size={20} />
                                </button>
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
                                src={adjustingPhoto.local ? adjustingPhoto.url : (getGalleryImageUrl(adjustingPhoto.url, { width: 1000 }) || FALLBACK_GALLERY_IMAGE)}
                                alt={adjustingPhoto.caption || `Gallery photo ${adjustingIndex + 1}`}
                                onError={(event) => {
                                    event.currentTarget.onerror = null;
                                    event.currentTarget.src = FALLBACK_GALLERY_IMAGE;
                                }}
                                style={getPhotoFramingStyle(adjustingPhoto)}
                            />
                            <span>
                                {adjustingPhoto.fit === 'cover' ? 'Fill frame' : 'Full photo'} · {Number(adjustingPhoto.zoom || 1).toFixed(2)}× · {Math.round(adjustingPhoto.position_x ?? 50)}%/{Math.round(adjustingPhoto.position_y ?? 50)}%
                            </span>
                            <button
                                type="button"
                                className="gallery-adjust-resize-handle"
                                title="Drag to resize or zoom the photo"
                                aria-label="Drag to resize or zoom the photo"
                                onPointerDown={startPhotoResize}
                                onPointerMove={movePhotoResize}
                                onPointerUp={() => { resizeOrigin.current = null; }}
                                onPointerCancel={() => { resizeOrigin.current = null; }}
                            >
                                <Maximize2 size={17} />
                            </button>
                        </div>

                        <div className="gallery-adjust-options">
                            <div className="gallery-adjust-size-row">
                                <span>Grid tile size</span>
                                <div className="gallery-manager-size-group" role="group" aria-label="Grid tile size">
                                    {['small', 'medium', 'large'].map((size) => (
                                        <button
                                            key={size}
                                            type="button"
                                            aria-pressed={(adjustingPhoto.size || 'medium') === size}
                                            onClick={() => setPhotoSize(adjustingPhoto.id, size)}
                                            title={`${size[0].toUpperCase()}${size.slice(1)} grid size`}
                                        >
                                            {size[0].toUpperCase()}
                                        </button>
                                    ))}
                                </div>
                                <span>{adjustingPhoto.size || 'medium'}</span>
                            </div>

                            <div className="gallery-adjust-framing-actions">
                                <div className="gallery-adjust-fit" role="group" aria-label="Image fit">
                                    <button
                                        type="button"
                                        aria-pressed={(adjustingPhoto.fit || 'contain') === 'contain'}
                                        onClick={() => updatePhotoById(adjustingPhoto.id, { fit: 'contain' })}
                                    >
                                        Show full photo
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={adjustingPhoto.fit === 'cover'}
                                        onClick={() => updatePhotoById(adjustingPhoto.id, { fit: 'cover' })}
                                    >
                                        Fill frame
                                    </button>
                                </div>
                                <button
                                    type="button"
                                    className="gallery-adjust-reset"
                                    onClick={() => updatePhotoById(adjustingPhoto.id, { zoom: 1, position_x: 50, position_y: 50 })}
                                >
                                    <RotateCcw size={14} />
                                    <span>Reset framing</span>
                                </button>
                            </div>

                            <label className="gallery-adjust-zoom">
                                Zoom <span>{Number(adjustingPhoto.zoom || 1).toFixed(2)}×</span>
                                <input
                                    type="range"
                                    min="1"
                                    max="3"
                                    step="0.05"
                                    value={adjustingPhoto.zoom || 1}
                                    onChange={(event) => updatePhotoById(adjustingPhoto.id, { zoom: Number(event.target.value) })}
                                />
                            </label>

                            <p>
                                “Show full photo” keeps the entire image visible. Choose “Fill frame” or increase zoom above 1× and drag to pan cleanly across both axes.
                            </p>

                            <div className="gallery-adjust-fields">
                                <label className="gallery-adjust-field gallery-adjust-field--full">
                                    Caption
                                    <input
                                        type="text"
                                        className="gallery-adjust-input"
                                        maxLength={180}
                                        value={adjustingPhoto.caption || ''}
                                        onChange={(event) => updatePhotoById(adjustingPhoto.id, { caption: event.target.value })}
                                        placeholder="Describe the build, circuit, or workshop moment…"
                                    />
                                </label>

                                <label className="gallery-adjust-field">
                                    Maker credit
                                    <input
                                        type="text"
                                        className="gallery-adjust-input"
                                        maxLength={120}
                                        value={adjustingPhoto.maker_name || ''}
                                        onChange={(event) => updatePhotoById(adjustingPhoto.id, { maker_name: event.target.value })}
                                        placeholder="e.g. Aarav / @tronix_lab"
                                    />
                                </label>

                                <div className="gallery-adjust-field">
                                    <span>Tag / Category</span>
                                    <div className="gallery-adjust-tag-pills">
                                        {TAG_PRESETS.map((preset) => {
                                            const active = (adjustingPhoto.tag || '').toLowerCase() === preset.toLowerCase();
                                            return (
                                                <button
                                                    key={preset}
                                                    type="button"
                                                    aria-pressed={active}
                                                    className={`gallery-adjust-tag-pill${active ? ' is-active' : ''}`}
                                                    onClick={() => updatePhotoById(adjustingPhoto.id, { tag: active ? '' : preset })}
                                                >
                                                    {preset}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <input
                                        type="text"
                                        className="gallery-adjust-input"
                                        maxLength={60}
                                        value={adjustingPhoto.tag || ''}
                                        onChange={(event) => updatePhotoById(adjustingPhoto.id, { tag: event.target.value })}
                                        placeholder="Or type a custom tag…"
                                        aria-label="Custom tag or category"
                                    />
                                </div>

                                <div className="gallery-adjust-field gallery-adjust-field--full">
                                    <span>
                                        Tag Products Used ({(adjustingPhoto.product_ids || []).length}/{MAX_LINKED_PRODUCTS})
                                    </span>
                                    <div className="gallery-adjust-product-picker">
                                        {(adjustingPhoto.products?.length > 0 || adjustingPhoto.product_ids?.length > 0) && (
                                            <div className="gallery-adjust-product-chips">
                                                {(adjustingPhoto.products?.length
                                                    ? adjustingPhoto.products
                                                    : adjustingPhoto.product_ids.map((id) => ({ id, title: `Product #${id}` }))
                                                ).map((prod) => (
                                                    <span key={prod.id} className="gallery-adjust-product-chip">
                                                        <span>{prod.title}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => removeProductFromPhoto(adjustingPhoto.id, prod.id)}
                                                            aria-label={`Remove ${prod.title}`}
                                                        >
                                                            <X size={12} />
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        )}

                                        <div className="relative">
                                            <Search
                                                size={15}
                                                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
                                            />
                                            <input
                                                type="search"
                                                className="gallery-adjust-product-search"
                                                style={{ paddingLeft: '34px' }}
                                                value={productQuery}
                                                onChange={(event) => setProductQuery(event.target.value)}
                                                placeholder="Search Tronix365 parts (e.g. ESP32, servo, OLED)…"
                                                aria-label="Search products used in this build"
                                            />
                                        </div>

                                        {searchingProducts && (
                                            <div className="flex items-center gap-2 px-1 text-xs text-slate-400">
                                                <LoaderCircle size={13} className="animate-spin text-cyan-300" />
                                                <span>Searching catalog…</span>
                                            </div>
                                        )}

                                        {!searchingProducts && productQuery.trim() && productResults.length === 0 && (
                                            <div className="px-1 text-xs text-slate-400">
                                                No matching products found for “{productQuery.trim()}”.
                                            </div>
                                        )}

                                        {productResults.length > 0 && (
                                            <div className="gallery-adjust-product-results">
                                                {productResults.map((product) => {
                                                    const isAdded = (adjustingPhoto.product_ids || []).includes(product.id);
                                                    const limitReached = !isAdded && (adjustingPhoto.product_ids || []).length >= MAX_LINKED_PRODUCTS;
                                                    return (
                                                        <button
                                                            key={product.id}
                                                            type="button"
                                                            disabled={limitReached}
                                                            className="gallery-adjust-product-option"
                                                            onClick={() => toggleProductOnPhoto(adjustingPhoto.id, product)}
                                                        >
                                                            <span className="truncate">{product.title}</span>
                                                            <span className="shrink-0 font-mono text-xs text-cyan-300">
                                                                {isAdded ? 'Tagged ✓' : (product.price != null ? `₹${product.price}` : 'Add')}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="gallery-adjust-footer">
                                <button
                                    type="button"
                                    className="gallery-adjust-replace-btn"
                                    onClick={() => triggerReplacePhoto(adjustingPhoto.id)}
                                >
                                    <RefreshCw size={14} />
                                    <span>Replace photo</span>
                                </button>
                                <button type="button" className="gallery-adjust-done" onClick={closePhotoEditor}>
                                    Done
                                </button>
                            </div>
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
};

export default GalleryManager;

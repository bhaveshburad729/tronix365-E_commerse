/**
 * Helper utility to construct full image URLs from paths.
 * If the path is already an absolute URL (http:// or https://), it returns it as is.
 * If the path is a relative path (e.g., /uploads/...), it prepends the backend base URL.
 */
export const getImageUrl = (imagePath) => {
    // Return null instead of empty string to prevent React <img> src="" warnings
    if (!imagePath) return null;

    // Return a gorgeous local SVG placeholder if placehold.co or No Image is requested
    if (imagePath.includes('placehold.co') || imagePath.includes('No+Image')) {
        return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="100%" height="100%" fill="%231a1921"/><rect width="90%" height="90%" x="5%" y="5%" rx="20" fill="%230f0e13" stroke="%233f3e46" stroke-width="2"/><path d="M150 140 A 10 10 0 1 1 130 140 A 10 10 0 1 1 150 140" fill="%23a78bfa"/><path d="M80 300 L180 200 L260 270 L320 220 L350 250" stroke="%23a78bfa" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text x="50%" y="82%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="20" font-weight="600" fill="%239ca3af">No Image Available</text></svg>`;
    }

    // If it's an external URL or data URI, return as-is
    if (imagePath.startsWith('http://') || imagePath.startsWith('https://') || imagePath.startsWith('data:')) {
        return imagePath;
    }

    // Treat it as a path relative to the backend
    const backendUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000';

    // Ensure smooth concatenation
    if (imagePath.startsWith('/')) {
        return `${backendUrl}${imagePath}`;
    }
    return `${backendUrl}/${imagePath}`;
};

/**
 * High-definition hardware-themed fallback image for blog articles when cover or in-article
 * images are unavailable or fail to load.
 */
export const FALLBACK_BLOG_IMAGE = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><defs><linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%230f172a"/><stop offset="100%" stop-color="%23020617"/></linearGradient><linearGradient id="glow" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="%2310b981"/><stop offset="100%" stop-color="%2306b6d4"/></linearGradient></defs><rect width="100%" height="100%" fill="url(%23bg)"/><rect width="96%" height="93%" x="2%" y="3.5%" rx="16" fill="%231e293b" stroke="%23334155" stroke-width="1.5"/><circle cx="400" cy="190" r="46" fill="%2310b981" opacity="0.12"/><path d="M375 190 L425 190 M400 165 L400 215" stroke="%2310b981" stroke-width="3.5" stroke-linecap="round"/><text x="50%" y="65%" dominant-baseline="middle" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="url(%23glow)">TRONIX365 ENGINEERING</text><text x="50%" y="74%" dominant-baseline="middle" text-anchor="middle" font-family="system-ui, sans-serif" font-size="12" font-weight="400" fill="%2394a3b8">Hardware Guides &amp; Research</text></svg>`;

/**
 * Sleek dark slate/violet SVG fallback for broken or unavailable gallery thumbnails.
 */
export const FALLBACK_GALLERY_IMAGE = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><defs><linearGradient id="gbg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="%23060710"/><stop offset="55%" stop-color="%230f172a"/><stop offset="100%" stop-color="%23111629"/></linearGradient><linearGradient id="gstroke" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="%238b5cf6"/><stop offset="100%" stop-color="%2306b6d4"/></linearGradient></defs><rect width="800" height="600" fill="url(%23gbg)"/><rect x="24" y="24" width="752" height="552" rx="18" fill="%23111629" fill-opacity="0.88" stroke="%23a78bfa" stroke-opacity="0.28" stroke-width="1.5"/><path d="M54 90 V54 H90 M710 54 H746 V90 M54 510 V546 H90 M710 546 H746 V510" fill="none" stroke="url(%23gstroke)" stroke-width="2.5" stroke-linecap="round"/><circle cx="400" cy="252" r="54" fill="%238b5cf6" fill-opacity="0.14" stroke="%23a78bfa" stroke-opacity="0.4" stroke-width="1.5"/><rect x="366" y="228" width="68" height="48" rx="9" fill="none" stroke="%2322d3ee" stroke-width="2.5"/><circle cx="400" cy="252" r="13" fill="none" stroke="%23a78bfa" stroke-width="2.5"/><circle cx="421" cy="239" r="3" fill="%2322d3ee"/><text x="400" y="348" dominant-baseline="middle" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="700" letter-spacing="3" fill="%23f8fafc">TRONIX365 GALLERY</text><text x="400" y="380" dominant-baseline="middle" text-anchor="middle" font-family="ui-monospace, monospace" font-size="13" font-weight="500" fill="%2394a3b8">FRAME TEMPORARILY UNAVAILABLE</text></svg>`;

const CLOUDINARY_UPLOAD_MARKER = '/image/upload/';
const CLOUDINARY_TRANSFORM_TOKEN_RE = /^(?:a|ac|af|ar|b|bo|c|co|cs|d|dl|dn|dpr|du|e|eo|f|fl|fn|fps|g|h|if|ki|l|o|p|pg|q|r|so|t|u|vc|vs|w|x|y|z)_[^/]+$/;

const hasCloudinaryTransforms = (afterUpload) => {
    const slashIndex = afterUpload.indexOf('/');
    if (slashIndex === -1) return false;
    const firstSegment = afterUpload.slice(0, slashIndex);
    if (!firstSegment || /^v\d+$/.test(firstSegment)) return false;
    return firstSegment.split(',').every((token) => CLOUDINARY_TRANSFORM_TOKEN_RE.test(token));
};

/**
 * Resolves a gallery image URL via getImageUrl and optionally injects Cloudinary
 * responsive width transforms (f_auto,q_auto,w_{width},c_limit/) when width is provided
 * and no explicit transformations already exist on the URL.
 */
export const getGalleryImageUrl = (imagePath, { width } = {}) => {
    if (!imagePath) return null;
    if (typeof imagePath === 'string' && imagePath.startsWith('blob:')) return imagePath;

    const resolved = getImageUrl(imagePath);
    if (!resolved) return null;

    const targetWidth = width === undefined || width === null ? NaN : Math.round(Number(width));
    if (!Number.isFinite(targetWidth) || targetWidth <= 0) {
        return resolved;
    }

    const markerIndex = resolved.indexOf(CLOUDINARY_UPLOAD_MARKER);
    if (markerIndex === -1) {
        return resolved;
    }

    const prefix = resolved.slice(0, markerIndex + CLOUDINARY_UPLOAD_MARKER.length);
    const afterUpload = resolved.slice(markerIndex + CLOUDINARY_UPLOAD_MARKER.length);
    if (!afterUpload || hasCloudinaryTransforms(afterUpload)) {
        return resolved;
    }

    return `${prefix}f_auto,q_auto,w_${targetWidth},c_limit/${afterUpload}`;
};

/**
 * Formats HTML content of blog articles so that all relative media URLs (/uploads/...)
 * are automatically rewritten with the full backend URL, ensuring they render correctly
 * on both development (localhost:5173) and production deployments.
 */
export const formatBlogHtml = (htmlContent) => {
    if (!htmlContent || typeof htmlContent !== 'string') return '';
    const backendUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000';

    // 1. Separate img tags with fallback image onerror
    let formatted = htmlContent.replace(
        /<img\b([^>]*?)\bsrc=["'](\/uploads\/[^"']+)["']([^>]*>)/gi,
        (match, before, path, after) => {
            const hasOnError = /onerror=/i.test(match);
            const fullUrl = `${backendUrl}${path}`;
            if (hasOnError) {
                return `<img${before}src="${fullUrl}"${after}`;
            }
            return `<img${before}src="${fullUrl}" onerror="this.onerror=null; this.src='${FALLBACK_BLOG_IMAGE}';"${after}`;
        }
    );

    // 2. Video and audio source tags (do not attach image onerror)
    formatted = formatted.replace(
        /<(video|source|audio)\b([^>]*?)\bsrc=["'](\/uploads\/[^"']+)["']([^>]*>)/gi,
        (match, tag, before, path, after) => `<${tag}${before}src="${backendUrl}${path}"${after}`
    );

    // 3. Video poster attribute
    formatted = formatted.replace(
        /poster=["'](\/uploads\/[^"']+)["']/gi,
        (match, path) => `poster="${backendUrl}${path}"`
    );

    return formatted;
};

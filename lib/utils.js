/**
 * Normalize user-entered URL (trims spaces, prepends https:// if missing)
 */
export function normalizeUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    let cleaned = raw.trim();
    if (!cleaned) return '';
    if (!/^https?:\/\//i.test(cleaned)) {
        cleaned = `https://${cleaned}`;
    }
    return cleaned;
}

/**
 * Detect platform from URL across major video & social platforms
 */
export function detectPlatform(url) {
    const normalized = normalizeUrl(url);
    if (!normalized) return null;

    let host = '';
    try {
        host = new URL(normalized).hostname.toLowerCase().replace(/^www\./, '');
    } catch (_) {
        host = normalized.toLowerCase();
    }

    if (host.includes('youtube.com') || host === 'youtu.be' || host.endsWith('.youtu.be')) {
        return 'youtube';
    }
    if (host.includes('tiktok.com')) {
        return 'tiktok';
    }
    if (host.includes('instagram.com') || host === 'instagr.am' || host.includes('ddinstagram.com')) {
        return 'instagram';
    }
    if (host.includes('facebook.com') || host === 'fb.watch' || host.endsWith('.fb.watch') || host === 'fb.com') {
        return 'facebook';
    }
    if (host.includes('pinterest.') || host === 'pin.it') {
        return 'pinterest';
    }
    if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com') || host.includes('vxtwitter.com') || host.includes('fxtwitter.com')) {
        return 'twitter';
    }
    if (host.includes('reddit.com') || host === 'redd.it' || host.endsWith('.redd.it')) {
        return 'reddit';
    }
    if (host.includes('vimeo.com')) {
        return 'vimeo';
    }
    if (host.includes('soundcloud.com')) {
        return 'soundcloud';
    }

    return null;
}

/**
 * Validate URL format
 */
export function isValidUrl(string) {
    const normalized = normalizeUrl(string);
    if (!normalized) return false;
    try {
        const parsed = new URL(normalized);
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.');
    } catch (_) {
        return false;
    }
}

/**
 * Format file size
 */
export function formatFileSize(bytes) {
    if (!bytes || bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

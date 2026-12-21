import axios from 'axios';

const CHROME_HEADERS = {
    'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Sec-Fetch-Mode': 'navigate',
};

const GOOGLEBOT_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
};

function buildIgHeaders(baseHeaders = CHROME_HEADERS, extra = {}) {
    const headers = { ...baseHeaders, ...extra };
    const sid = process.env.IG_SESSIONID?.trim();
    if (sid) {
        const dsUserId = sid.split(/%3A|:/i)[0];
        const csrf = process.env.IG_CSRFTOKEN?.trim() || 'missing';
        headers.Cookie =
            dsUserId && /^\d+$/.test(dsUserId)
                ? `sessionid=${sid}; ds_user_id=${dsUserId}; csrftoken=${csrf};`
                : `sessionid=${sid}; csrftoken=${csrf};`;
        headers['X-CSRFToken'] = csrf;
    }
    return headers;
}

/**
 * Strategy 1: Instagram's web_profile_info JSON API (used when IG_SESSIONID is configured on cloud hosts)
 */
async function fetchViaWebProfileInfo(username) {
    if (!process.env.IG_SESSIONID?.trim()) return null;
    try {
        const res = await axios.get(
            `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`,
            {
                headers: buildIgHeaders(
                    {
                        'User-Agent': CHROME_HEADERS['User-Agent'],
                        Accept: '*/*',
                        'Accept-Language': 'en-US,en;q=0.9',
                        'X-IG-App-ID': '936619743392459',
                        'X-Requested-With': 'XMLHttpRequest',
                        Referer: `https://www.instagram.com/${username}/`,
                    }
                ),
                timeout: 10000,
                validateStatus: (s) => s < 500,
            }
        );

        const user = res.data?.data?.user;
        if (!user || !user.username) return null;

        const rawPic = user.profile_pic_url_hd || user.profile_pic_url || '';
        const hasProfilePic = !isDefaultInstagramAvatar(rawPic, '');
        const edges = user.edge_owner_to_timeline_media?.edges || [];

        const posts = edges.map(({ node }, idx) => {
            const isVideo = Boolean(node.is_video || node.__typename === 'GraphVideo');
            const caption = node.edge_media_to_caption?.edges?.[0]?.node?.text || '';
            const sidecarEdges = node.edge_sidecar_to_children?.edges || [];
            const slides =
                sidecarEdges.length > 0
                    ? sidecarEdges
                        .map((e) => ({ url: e.node?.display_url || '' }))
                        .filter((s) => s.url)
                    : node.display_url
                        ? [{ url: node.display_url }]
                        : [];

            return {
                id: String(node.id || `wp_${idx}`),
                shortcode: node.shortcode || '',
                caption,
                thumbnail: node.display_url || node.thumbnail_src || '',
                videoUrl: node.video_url || '',
                isVideo,
                isCarousel: sidecarEdges.length > 1,
                likes: node.edge_liked_by?.count ?? node.edge_media_preview_like?.count ?? 0,
                comments: node.edge_media_to_comment?.count ?? 0,
                takenAt: node.taken_at_timestamp || null,
                slides,
            };
        });

        const reels = posts.filter((p) => p.isVideo);

        return {
            username: user.username.toLowerCase(),
            fullName: user.full_name || user.username,
            bio: user.biography || '',
            website: user.external_url || '',
            profilePicUrl: hasProfilePic ? rawPic : '',
            hasProfilePic,
            hasActiveStory: false,
            latestStoryTimestamp: 0,
            followersCount: user.edge_followed_by?.count ?? 0,
            followingCount: user.edge_follow?.count ?? 0,
            postsCount: user.edge_owner_to_timeline_media?.count ?? posts.length,
            isPrivate: Boolean(user.is_private),
            isVerified: Boolean(user.is_verified),
            posts,
            reels,
            highlights: [],
        };
    } catch {
        return null;
    }
}

/**
 * Extract clean username from raw input (@user, user, or https://instagram.com/user/)
 */
export function extractInstagramUsername(input) {
    if (!input || typeof input !== 'string') return '';
    let s = input.trim();
    const urlMatch = s.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
    if (urlMatch && urlMatch[1]) {
        const reserved = ['p', 'reel', 'reels', 'stories', 'explore', 'tv', 'accounts', 'direct'];
        if (!reserved.includes(urlMatch[1].toLowerCase())) {
            s = urlMatch[1];
        }
    }
    return s.replace(/^@/, '').replace(/\/.*$/, '').trim().toLowerCase();
}

/**
 * Safely decode JSON-escaped strings (fixes \u0025, \u0026, \/, surrogate emoji pairs)
 */
export function decodeJsonString(raw) {
    if (!raw || typeof raw !== 'string') return '';
    try {
        return JSON.parse(`"${raw.replace(/(?<!\\)"/g, '\\"')}"`);
    } catch {
        return raw
            .replace(/\\\//g, '/')
            .replace(/\\u0026/g, '&')
            .replace(/\\u0025/g, '%')
            .replace(/\\n/g, '\n')
            .replace(/&amp;/g, '&');
    }
}

/**
 * Detect whether an avatar URL is missing or Instagram's blank default anonymous silhouette
 */
export function isDefaultInstagramAvatar(url, html = '') {
    if (!url || typeof url !== 'string' || !url.startsWith('http')) return true;
    const u = url.toLowerCase();
    if (
        u.includes('44884218_345707102882519_2446069589734326272_n') ||
        u.includes('84688273_176159830277856') ||
        u.includes('anonymous_profile_pic') ||
        u.includes('yw5vbnltb3vzx3byb2zpbgvfcglj') || // Base64 "anonymous_profile_pic"
        u.includes('default_profile') ||
        u.includes('/rsrc.php/')
    ) {
        return true;
    }
    if (html && html.includes('"has_anonymous_profile_picture":true')) {
        return true;
    }
    return false;
}

function pkToShortcode(pkStr) {
    if (!pkStr) return '';
    try {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
        let pk = BigInt(pkStr);
        let code = '';
        while (pk > 0n) {
            const rem = Number(pk % 64n);
            code = chars[rem] + code;
            pk = pk / 64n;
        }
        return code;
    } catch {
        return '';
    }
}

export function makeProxyUrl(rawUrl, filename, download = false) {
    if (!rawUrl) return '';
    const dl = download ? '&download=true' : '';
    return `/api/proxy-image?url=${encodeURIComponent(rawUrl)}&filename=${encodeURIComponent(filename)}${dl}`;
}

function extractSlidesFromPolarisNode(raw) {
    const slides = [];
    const seen = new Set();

    const candRegex = /"candidates":\[\{[^}]*?"url":"((?:[^"\\]|\\.)+)"[^}]*?\}/g;
    let m;
    while ((m = candRegex.exec(raw)) !== null) {
        const decoded = decodeJsonString(m[1]);
        if (!decoded || !decoded.startsWith('http')) continue;
        const baseKey = decoded.split('?')[0];
        if (seen.has(baseKey)) continue;
        seen.add(baseKey);
        slides.push({ url: decoded });
    }

    // Fallback for polaris_clips_connection (/reels/ tab) which stores cover in "display_uri"
    if (slides.length === 0) {
        const dispMatch = raw.match(/"display_uri":"((?:[^"\\]|\\.)+)"/);
        if (dispMatch && dispMatch[1]) {
            const decoded = decodeJsonString(dispMatch[1]);
            if (decoded && decoded.startsWith('http')) {
                slides.push({ url: decoded });
            }
        }
    }

    return slides;
}

/**
 * Parse XIGPolarisCarouselMedia / XIGPolarisImageMedia / XIGPolarisVideoMedia nodes from HTML
 */
function parsePolarisMediaNodes(html) {
    if (!html) return [];
    const list = [];
    const seenPks = new Set();
    const nodeRegex =
        /"node":\{"__typename":"XIGPolaris(CarouselMedia|ImageMedia|VideoMedia)"[\s\S]*?(?="node":\{"__typename":|"cursor":|"page_info":|\}\]\}\})/g;
    let match;

    while ((match = nodeRegex.exec(html)) !== null) {
        const typeKind = match[1];
        const raw = match[0];
        const pkMatch = raw.match(/"pk":"(\d+)"/);
        const pk = pkMatch ? pkMatch[1] : `p_${list.length}`;
        if (seenPks.has(pk)) continue;
        seenPks.add(pk);

        const codeMatch = raw.match(/"code":"([A-Za-z0-9_-]+)"/);
        const code = codeMatch ? codeMatch[1] : /^\d+$/.test(pk) ? pkToShortcode(pk) : '';

        const captionMatch =
            raw.match(/"caption":\{"pk":"[^"]*","text":"((?:[^"\\]|\\.)*)"/) ||
            raw.match(/"caption":\{"text":"((?:[^"\\]|\\.)*)"/) ||
            raw.match(/"text":"((?:[^"\\]|\\.)+)"/);
        const caption = captionMatch ? decodeJsonString(captionMatch[1]) : '';

        const slides = extractSlidesFromPolarisNode(raw);
        const thumbnail = slides[0]?.url || '';

        // Direct video URL if embedded in node
        const vidMatch = raw.match(/"video_versions":\[\{[^}]*?"url":"((?:[^"\\]|\\.)+)"/);
        const directVideoUrl = vidMatch ? decodeJsonString(vidMatch[1]) : '';

        const isVideo =
            typeKind === 'VideoMedia' ||
            raw.includes('"media_type":2') ||
            raw.includes('"product_type":"clips"') ||
            raw.includes('"is_video":true') ||
            Boolean(directVideoUrl);

        const isCarousel = typeKind === 'CarouselMedia' || raw.includes('"media_type":8') || slides.length > 1;
        const isPinned = raw.includes('"is_timeline_pinned":true');

        const likeMatch = raw.match(/"like_count":(\d+)/);
        const commentMatch = raw.match(/"comment_count":(\d+)/);
        const viewMatch = raw.match(/"play_count":(\d+)/) || raw.match(/"view_count":(\d+)/);
        const takenMatch = raw.match(/"taken_at":(\d+)/);

        if (thumbnail || caption) {
            list.push({
                id: pk,
                code,
                postUrl: code ? `https://www.instagram.com/p/${code}/` : '',
                caption,
                thumbnail,
                videoUrl: directVideoUrl,
                slides,
                isVideo,
                isCarousel,
                isPinned,
                likes: likeMatch ? parseInt(likeMatch[1], 10) : 0,
                comments: commentMatch ? parseInt(commentMatch[1], 10) : 0,
                views: viewMatch ? parseInt(viewMatch[1], 10) : 0,
                takenAt: takenMatch ? parseInt(takenMatch[1], 10) : null,
            });
        }
    }

    return list;
}

/**
 * Parse 100% REAL XIGHighlightReel nodes from Chrome profile HTML (NO synthetic highlights!)
 */
function parseRealHighlights(html) {
    if (!html) return [];
    const highlights = [];
    const seenIds = new Set();

    const hlRegex =
        /"node":\{"id":"(\d+)","title":"((?:[^"\\]|\\.)*)","cover_media_cropped_thumbnail_url":"((?:[^"\\]|\\.)+)"[^}]*?"__typename":"XIGHighlightReel"\}/g;
    let m;
    while ((m = hlRegex.exec(html)) !== null) {
        const id = m[1];
        if (seenIds.has(id)) continue;
        seenIds.add(id);

        const title = decodeJsonString(m[2]) || 'Highlight';
        const coverUrl = decodeJsonString(m[3]);
        if (coverUrl) {
            highlights.push({
                id,
                title,
                coverUrl,
            });
        }
    }

    return highlights;
}

/**
 * Fetch Instagram profile data:
 * Combines Chrome Desktop navigation HTML (for real XIGHighlightReel, exact counts, active story status)
 * + Googlebot HTML (for og:description exact total posts count) + /reels/ tab (for all actual Reels/Videos).
 */
export async function getInstagramProfile(rawInput) {
    const username = extractInstagramUsername(rawInput);
    if (!username || !/^[a-z0-9._]{1,30}$/.test(username)) {
        throw new Error('Please enter a valid Instagram username or profile link.');
    }

    const [webApiData, chromeProfileRes, botProfileRes, reelsRes] = await Promise.allSettled([
        fetchViaWebProfileInfo(username),
        axios.get(`https://www.instagram.com/${username}/`, {
            headers: buildIgHeaders(CHROME_HEADERS),
            timeout: 12000,
            validateStatus: (s) => s < 500,
        }),
        axios.get(`https://www.instagram.com/${username}/`, {
            headers: buildIgHeaders(GOOGLEBOT_HEADERS),
            timeout: 12000,
            validateStatus: (s) => s < 500,
        }),
        axios.get(`https://www.instagram.com/${username}/reels/`, {
            headers: buildIgHeaders(CHROME_HEADERS),
            timeout: 12000,
            validateStatus: (s) => s < 500,
        }),
    ]);

    const apiResult = webApiData.status === 'fulfilled' ? webApiData.value : null;
    if (apiResult?.notFound) {
        throw new Error('User not found. Check the spelling or the account may have been deleted/renamed.');
    }

    const chromeRes = chromeProfileRes.status === 'fulfilled' ? chromeProfileRes.value : null;
    const botRes = botProfileRes.status === 'fulfilled' ? botProfileRes.value : null;
    const rRes = reelsRes.status === 'fulfilled' ? reelsRes.value : null;

        if (!apiResult && (chromeRes?.status === 404 || botRes?.status === 404) && !chromeRes?.data?.includes?.(`"username":"${username}"`)) {
            throw new Error('User not found. Check the spelling or the account may have been deleted/renamed.');
        }

        const chromeHtml = typeof chromeRes?.data === 'string' ? chromeRes.data : '';
        const botHtml = typeof botRes?.data === 'string' ? botRes.data : '';
        const reelsHtml = typeof rRes?.data === 'string' ? rRes.data : '';
        const primaryHtml = chromeHtml.length > 20000 ? chromeHtml : botHtml;

        // If web_profile_info API succeeded, merge any real highlights/reels from HTML and return immediately!
        if (apiResult && !apiResult.notFound) {
            const htmlHighlights = parseRealHighlights(chromeHtml.length ? chromeHtml : botHtml);
            const dedicatedReels = parsePolarisMediaNodes(reelsHtml).filter((item) => item.isVideo);
            const reelSeen = new Set((apiResult.reels || []).map((r) => r.shortcode || r.id));
            const mergedReels = [...(apiResult.reels || [])];
            for (const r of dedicatedReels) {
                if (!reelSeen.has(r.shortcode || r.id)) {
                    reelSeen.add(r.shortcode || r.id);
                    mergedReels.push(r);
                }
            }
            return enrichProfile(
                {
                    ...apiResult,
                    reels: mergedReels,
                    highlights: htmlHighlights,
                },
                username
            );
        }

        if (!primaryHtml) {
            throw new Error('Could not reach Instagram right now. Please try again in a moment.');
        }

        // Detect Instagram cloud/datacenter IP login wall (Instagram returns 200 OK with "Login • Instagram" title on AWS/Vercel IPs!)
        const finalUrl = chromeRes?.request?.res?.responseUrl || botRes?.request?.res?.responseUrl || '';
        const combinedHtml = primaryHtml + botHtml;
        const isLoginPageTitle =
            /<title>\s*Login\s*(?:•|&#x2022;|&bull;)\s*Instagram\s*<\/title>/i.test(combinedHtml) ||
            /property="og:title"\s+content="Login\s*(?:•|&#x2022;|&bull;)\s*Instagram"/i.test(combinedHtml);
        const hasRealProfileSignal =
            combinedHtml.toLowerCase().includes(`"username":"${username}"`) ||
            /"follower_count":\d+/.test(combinedHtml) ||
            /content="[^"]*Followers/i.test(combinedHtml);

        if (
            !hasRealProfileSignal &&
            (isLoginPageTitle ||
                finalUrl.includes('/accounts/login') ||
                chromeRes?.status === 429 ||
                chromeRes?.status === 401)
        ) {
            throw new Error(
                'Instagram blocked unauthenticated access from this cloud server IP (Login wall). To unlock live Instagram viewing on Vercel/cloud hosting, add IG_SESSIONID in your hosting Environment Variables and redeploy.'
            );
        }

        if (
            (primaryHtml.includes('Page Not Found') || primaryHtml.includes("Sorry, this page isn't available")) &&
            !primaryHtml.includes(`"username":"${username}"`)
        ) {
            throw new Error('User not found. Check the spelling or the account may have been deleted/renamed.');
        }

        // 1. Stats (exact counts from JSON + og:description total Posts count!)
        let followers = null;
        let following = null;
        let postsCount = null;

        const fcJson = primaryHtml.match(/"follower_count":(\d+)/) || botHtml.match(/"follower_count":(\d+)/);
        const flcJson = primaryHtml.match(/"following_count":(\d+)/) || botHtml.match(/"following_count":(\d+)/);
        const mcJson = primaryHtml.match(/"media_count":(\d+)/) || botHtml.match(/"media_count":(\d+)/);

        if (fcJson) followers = parseInt(fcJson[1], 10);
        if (flcJson) following = parseInt(flcJson[1], 10);
        if (mcJson) postsCount = parseInt(mcJson[1], 10);

        const descMatch = (botHtml || primaryHtml).match(/content="([^"]*followers[^"]*)"/i);
        if (descMatch) {
            const statsPart = descMatch[1].split('-')[0] || '';
            const fMatch = statsPart.match(/([0-9.,KMkm]+)\s*Followers/i);
            const flMatch = statsPart.match(/([0-9.,KMkm]+)\s*Following/i);
            const pMatch = statsPart.match(/([0-9.,KMkm]+)\s*Posts/i);
            if (followers === null && fMatch) followers = fMatch[1];
            if (following === null && flMatch) following = flMatch[1];
            if (postsCount === null && pMatch) postsCount = pMatch[1];
        }

        // 2. Full Name
        let fullName = username;
        const fullNameJson = primaryHtml.match(/"full_name":"((?:[^"\\]|\\.)*)"/) || botHtml.match(/"full_name":"((?:[^"\\]|\\.)*)"/);
        if (fullNameJson && fullNameJson[1] !== undefined) {
            fullName = decodeJsonString(fullNameJson[1]) || username;
        } else {
            const titleMatch = (botHtml || primaryHtml).match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
            if (titleMatch) {
                const clean = titleMatch[1].replace(/&#064;/g, '@').replace(/&#2022;/g, '•');
                const namePart = clean.split('(')[0]?.trim();
                if (namePart) fullName = namePart;
            }
        }

        // 3. Profile Picture + Strict "No Profile Picture" Detection
        const hdPicMatch =
            primaryHtml.match(/"profile_pic_url_hd":"((?:[^"\\]|\\.)+)"/) ||
            primaryHtml.match(/"hd_profile_pic_url_info":\{[^}]*"url":"((?:[^"\\]|\\.)+)"/) ||
            botHtml.match(/"profile_pic_url_hd":"((?:[^"\\]|\\.)+)"/);
        const jsonPicMatch =
            primaryHtml.match(/"profile_pic_url":"((?:[^"\\]|\\.)+)"/) ||
            botHtml.match(/"profile_pic_url":"((?:[^"\\]|\\.)+)"/);
        const ogImgMatch = (botHtml || primaryHtml).match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);

        const bestRawPic = hdPicMatch
            ? decodeJsonString(hdPicMatch[1])
            : ogImgMatch
                ? ogImgMatch[1].replace(/&amp;/g, '&')
                : jsonPicMatch
                    ? decodeJsonString(jsonPicMatch[1])
                    : '';

        const hasProfilePic = !isDefaultInstagramAvatar(bestRawPic, primaryHtml + botHtml);

        // 4. Bio & Website
        let bio = '';
        const bioJson = primaryHtml.match(/"biography":"((?:[^"\\]|\\.)*)"/) || botHtml.match(/"biography":"((?:[^"\\]|\\.)*)"/);
        if (bioJson && bioJson[1]) {
            bio = decodeJsonString(bioJson[1]).trim();
        }

        let website = '';
        const extMatch =
            primaryHtml.match(/"external_url":"((?:[^"\\]|\\.)+)"/) ||
            primaryHtml.match(/"bio_links":\[\{[^}]*"url":"((?:[^"\\]|\\.)+)"/);
        if (extMatch && extMatch[1]) {
            website = decodeJsonString(extMatch[1]);
        }

        // 5. Privacy, Verified & Active 24h Story Detection (latest_reel_media)
        const isPrivate =
            primaryHtml.includes('"is_private":true') ||
            botHtml.includes('"is_private":true') ||
            primaryHtml.toLowerCase().includes('this account is private');

        const isVerified =
            primaryHtml.includes('"is_verified":true') ||
            botHtml.includes('"is_verified":true');

        const storyTsMatch =
            primaryHtml.match(/"latest_reel_media":(\d+)/) ||
            botHtml.match(/"latest_reel_media":(\d+)/);
        const latestStoryTimestamp = storyTsMatch ? parseInt(storyTsMatch[1], 10) : 0;
        const nowSec = Math.floor(Date.now() / 1000);
        // Instagram stories expire after 24h (86400s); allow slight clock skew buffer
        const hasActiveStory = latestStoryTimestamp > 0 && Math.abs(nowSec - latestStoryTimestamp) < 100000;

        // 6. Actual Posts (from main profile timeline)
        const chromePosts = parsePolarisMediaNodes(chromeHtml);
        const botPosts = parsePolarisMediaNodes(botHtml);
        const mainPosts = chromePosts.length >= botPosts.length ? chromePosts : botPosts;

        // 7. Actual Reels / Videos (from dedicated /reels/ tab + any VideoMedia on main timeline)
        const dedicatedReels = parsePolarisMediaNodes(reelsHtml).filter((item) => item.isVideo);
        const reelSeen = new Set(dedicatedReels.map((r) => r.id));
        const mergedReels = [...dedicatedReels];
        for (const p of mainPosts) {
            if (p.isVideo && !reelSeen.has(p.id)) {
                reelSeen.add(p.id);
                mergedReels.push(p);
            }
        }

        if (postsCount === null) {
            postsCount = mainPosts.length;
        }

        // 8. 100% REAL Highlights (ONLY real XIGHighlightReel items — zero fake highlights)
        const realHighlights = parseRealHighlights(chromeHtml.length ? chromeHtml : botHtml);

        // If account is public and reports posts > 0, yet Instagram returned 0 posts/reels/avatar,
        // the cloud IP (or sessionid after IP change) was gated by Instagram's login/challenge wall.
        const numericPostsCount =
            typeof postsCount === 'number'
                ? postsCount
                : parseInt(String(postsCount || '0').replace(/,/g, ''), 10) || 0;
        if (!isPrivate && numericPostsCount > 0 && mainPosts.length === 0 && mergedReels.length === 0) {
            throw new Error(
                'Instagram blocked post & media loading from this cloud server IP (your IG_SESSIONID may have been challenged or expired when used from Vercel AWS). Open instagram.com in your burner account, check for any "Was this you?" security prompt, copy a fresh sessionid cookie, update IG_SESSIONID in Vercel, and redeploy.'
            );
        }

        return enrichProfile(
            {
                username,
                fullName,
                bio,
                website,
                profilePicUrl: hasProfilePic ? bestRawPic : '',
                hasProfilePic,
                hasActiveStory,
                latestStoryTimestamp,
                followersCount: followers ?? 0,
                followingCount: following ?? 0,
                postsCount: postsCount ?? 0,
                isPrivate,
                isVerified,
                posts: mainPosts,
                reels: mergedReels,
                highlights: realHighlights,
            },
            username
        );
    }

    function enrichMediaItem(post, username, prefix = 'post', index = 0) {
        const thumb = post.thumbnail || '';
        const slides = (post.slides && post.slides.length > 0 ? post.slides : thumb ? [{ url: thumb }] : []).map(
            (slide, sIdx) => ({
                url: slide.url,
                proxiedUrl: makeProxyUrl(slide.url, `${username}_${prefix}_${post.id}_${sIdx + 1}.jpg`, false),
                downloadUrl: makeProxyUrl(slide.url, `${username}_${prefix}_${post.id}_${sIdx + 1}.jpg`, true),
            })
        );

        return {
            ...post,
            proxiedThumbnail: slides[0]?.proxiedUrl || makeProxyUrl(thumb, `${username}_${prefix}_${index + 1}.jpg`, false),
            downloadThumbnail: slides[0]?.downloadUrl || makeProxyUrl(thumb, `${username}_${prefix}_${index + 1}.jpg`, true),
            proxiedVideoUrl: post.videoUrl
                ? makeProxyUrl(post.videoUrl, `${username}_${prefix}_${post.id}.mp4`, false)
                : '',
            downloadVideoUrl: post.videoUrl
                ? makeProxyUrl(post.videoUrl, `${username}_${prefix}_${post.id}.mp4`, true)
                : '',
            slides,
        };
    }

    function enrichProfile(data, username) {
        const rawPic = data.hasProfilePic ? data.profilePicUrl : '';
        const proxiedPic = rawPic ? makeProxyUrl(rawPic, `${username}_avatar.jpg`, false) : '';
        const downloadPic = rawPic ? makeProxyUrl(rawPic, `${username}_avatar_hd.jpg`, true) : '';

        const posts = (data.posts || []).map((p, idx) => enrichMediaItem(p, username, 'post', idx));
        const reels = (data.reels || []).map((r, idx) => enrichMediaItem(r, username, 'reel', idx));

        const highlights = (data.highlights || []).map((hl) => ({
            id: hl.id,
            title: hl.title,
            cover: makeProxyUrl(hl.coverUrl, `${username}_highlight_${hl.id}_cover.jpg`, false),
        }));

        return {
            ...data,
            profilePicUrl: rawPic,
            proxiedPic,
            downloadPic,
            posts,
            reels,
            highlights,
        };
    }

    /**
     * Fetch 100% REAL slides (photos + playable MP4 videos) inside an Instagram Highlight reel
     */
    export async function getInstagramHighlightItems(highlightId, username = 'instagram') {
        if (!highlightId || !/^\d+$/.test(String(highlightId))) {
            throw new Error('Invalid highlight ID.');
        }

        const res = await axios.get(`https://www.instagram.com/stories/highlights/${highlightId}/`, {
            headers: buildIgHeaders(CHROME_HEADERS),
            timeout: 14000,
            validateStatus: (s) => s < 500,
        });

        const html = typeof res.data === 'string' ? res.data : '';
        if (!html) {
            throw new Error('Empty response from highlight endpoint.');
        }

        const titleMatch = html.match(/"title":"((?:[^"\\]|\\.)+)"[^}]{0,200}"__typename":"XDTReelDict"/) ||
            html.match(/"__typename":"XDTReelDict"[^}]{0,300}"title":"((?:[^"\\]|\\.)+)"/);
        const title = titleMatch ? decodeJsonString(titleMatch[1]) : 'Highlight';

        // Locate "items":[ ... ] inside XDTReelDict
        const itemsIdx = html.indexOf('"items":[');
        if (itemsIdx === -1) {
            throw new Error('This highlight could not be loaded without login.');
        }

        // Extract each XDTMediaDict item block
        const itemsSection = html.slice(itemsIdx);
        const itemBlocks = itemsSection.split(/(?=\{"pk":"\d+","id":"\d+_\d+")/g).slice(1, 40);

        const items = [];
        for (let i = 0; i < itemBlocks.length; i++) {
            const block = itemBlocks[i];
            // Stop if we exited the items array into user/owner metadata
            const cutIdx = block.indexOf('"user":{"pk":');
            const cleanBlock = cutIdx !== -1 ? block.slice(0, cutIdx) : block;

            const pkM = cleanBlock.match(/"pk":"(\d+)"/);
            const pk = pkM ? pkM[1] : `hl_${i}`;

            const imgM = cleanBlock.match(/"image_versions2":\{"candidates":\[\{[^}]*?"url":"((?:[^"\\]|\\.)+)"/);
            const imgUrl = imgM ? decodeJsonString(imgM[1]) : '';

            const vidM = cleanBlock.match(/"video_versions":\[\{[^}]*?"url":"((?:[^"\\]|\\.)+)"/);
            const videoUrl = vidM ? decodeJsonString(vidM[1]) : '';

            const takenM = cleanBlock.match(/"taken_at":(\d+)/);
            const takenAt = takenM ? parseInt(takenM[1], 10) : null;

            if (imgUrl || videoUrl) {
                const isVideo = Boolean(videoUrl);
                items.push({
                    id: pk,
                    isVideo,
                    takenAt,
                    proxiedImageUrl: imgUrl
                        ? makeProxyUrl(imgUrl, `${username}_highlight_${highlightId}_${i + 1}.jpg`, false)
                        : '',
                    proxiedVideoUrl: videoUrl
                        ? makeProxyUrl(videoUrl, `${username}_highlight_${highlightId}_${i + 1}.mp4`, false)
                        : '',
                    downloadUrl: isVideo
                        ? makeProxyUrl(videoUrl, `${username}_highlight_${highlightId}_${i + 1}.mp4`, true)
                        : makeProxyUrl(imgUrl, `${username}_highlight_${highlightId}_${i + 1}.jpg`, true),
                    filename: isVideo
                        ? `${username}_highlight_${highlightId}_${i + 1}.mp4`
                        : `${username}_highlight_${highlightId}_${i + 1}.jpg`,
                });
            }
        }

        if (items.length === 0) {
            throw new Error('No public items found in this highlight.');
        }

        return {
            id: String(highlightId),
            title,
            items,
        };
    }

    /**
     * Resolve direct CDN MP4 video URL (and full carousel slides) for any public Post or Reel shortcode in ~350ms!
     */
    export async function resolveInstagramPostMedia(shortcode, username = 'instagram') {
        if (!shortcode || !/^[A-Za-z0-9_-]+$/.test(shortcode)) {
            throw new Error('Invalid post code.');
        }

        const res = await axios.get(`https://www.instagram.com/p/${shortcode}/`, {
            headers: buildIgHeaders(CHROME_HEADERS),
            timeout: 12000,
            validateStatus: (s) => s < 500,
        });

        const html = typeof res.data === 'string' ? res.data : '';
        const vidMatches = [...html.matchAll(/"video_versions":\[\{[^}]*?"url":"((?:[^"\\]|\\.)+)"/g)];
        const videos = [];
        const seen = new Set();

        for (const m of vidMatches) {
            const u = decodeJsonString(m[1]);
            const key = u.split('?')[0];
            if (u && !seen.has(key)) {
                seen.add(key);
                videos.push(u);
            }
        }

        if (videos.length === 0) {
            throw new Error('Direct video stream not found on page.');
        }

        const captionM =
            html.match(/"caption":\{"pk":"[^"]*","text":"((?:[^"\\]|\\.)*)"/) ||
            html.match(/"caption":\{"text":"((?:[^"\\]|\\.)*)"/) ||
            html.match(/<meta\s+property="og:title"\s+content="[^"]*on Instagram:\s*&quot;([^&]*)&quot;/i);
        const caption = captionM ? decodeJsonString(captionM[1]) : '';
        const takenM = html.match(/"taken_at":(\d+)/);

        return {
            shortcode,
            caption,
            takenAt: takenM ? parseInt(takenM[1], 10) : null,
            proxiedVideoUrl: makeProxyUrl(videos[0], `${username}_${shortcode}.mp4`, false),
            downloadVideoUrl: makeProxyUrl(videos[0], `${username}_${shortcode}.mp4`, true),
            filename: `${username}_${shortcode}.mp4`,
            allVideos: videos.map((v, idx) => ({
                proxiedVideoUrl: makeProxyUrl(v, `${username}_${shortcode}_${idx + 1}.mp4`, false),
                downloadVideoUrl: makeProxyUrl(v, `${username}_${shortcode}_${idx + 1}.mp4`, true),
            })),
        };
    }

    /**
     * Attempt to fetch active 24h stories for a username
     */
    export async function getInstagramActiveStories(username) {
        const clean = extractInstagramUsername(username);
        if (!clean) throw new Error('Invalid username.');

        const res = await axios.get(`https://www.instagram.com/stories/${clean}/`, {
            headers: buildIgHeaders(CHROME_HEADERS),
            timeout: 12000,
            validateStatus: (s) => s < 500,
        });

        const html = typeof res.data === 'string' ? res.data : '';
        const items = [];

        // Check if XDTMediaDict items are present in the logged-out story response
        const itemsIdx = html.indexOf('"items":[');
        if (itemsIdx !== -1) {
            const section = html.slice(itemsIdx);
            const blocks = section.split(/(?=\{"pk":"\d+")/g).slice(1, 30);
            for (let i = 0; i < blocks.length; i++) {
                const b = blocks[i];
                const imgM = b.match(/"image_versions2":\{"candidates":\[\{[^}]*?"url":"((?:[^"\\]|\\.)+)"/);
                const vidM = b.match(/"video_versions":\[\{[^}]*?"url":"((?:[^"\\]|\\.)+)"/);
                const imgUrl = imgM ? decodeJsonString(imgM[1]) : '';
                const videoUrl = vidM ? decodeJsonString(vidM[1]) : '';
                if (imgUrl || videoUrl) {
                    const isVideo = Boolean(videoUrl);
                    items.push({
                        id: `st_${i}`,
                        isVideo,
                        proxiedImageUrl: imgUrl ? makeProxyUrl(imgUrl, `${clean}_story_${i + 1}.jpg`, false) : '',
                        proxiedVideoUrl: videoUrl ? makeProxyUrl(videoUrl, `${clean}_story_${i + 1}.mp4`, false) : '',
                        downloadUrl: isVideo
                            ? makeProxyUrl(videoUrl, `${clean}_story_${i + 1}.mp4`, true)
                            : makeProxyUrl(imgUrl, `${clean}_story_${i + 1}.jpg`, true),
                        filename: isVideo ? `${clean}_story_${i + 1}.mp4` : `${clean}_story_${i + 1}.jpg`,
                    });
                }
            }
        }

        return {
            username: clean,
            items,
            gatedByInstagramLogin: items.length === 0,
        };
    }

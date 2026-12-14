import axios from 'axios';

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
function decodeJsonString(raw) {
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
 * Convert Instagram media PK to standard base64 shortcode
 */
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

function makeProxyUrl(rawUrl, filename, download = false) {
    if (!rawUrl) return '';
    const dl = download ? '&download=true' : '';
    return `/api/proxy-image?url=${encodeURIComponent(rawUrl)}&filename=${encodeURIComponent(filename)}${dl}`;
}

/**
 * Fetch Instagram profile data without requiring paid API keys,
 * with optional RapidAPI fallback if credentials are provided.
 */
export async function getInstagramProfile(rawInput) {
    const username = extractInstagramUsername(rawInput);
    if (!username || !/^[a-z0-9._]{1,30}$/.test(username)) {
        throw new Error('Please enter a valid Instagram username or profile link.');
    }

    // 1. Try RapidAPI if configured
    if (process.env.RAPIDAPI_KEY && process.env.RAPIDAPI_HOST) {
        try {
            const rapidData = await fetchFromRapidAPI(username);
            if (rapidData) return enrichProfile(rapidData, username);
        } catch (err) {
            console.warn('RapidAPI fetch failed, falling back to public crawler:', err.message);
        }
    }

    // 2. Fetch using resilient public crawler
    try {
        const crawlerData = await fetchFromCrawler(username);
        return enrichProfile(crawlerData, username);
    } catch (err) {
        console.error('Crawler fetch error:', err.message);
        throw new Error(err.message || 'Could not fetch Instagram profile. Please verify the username.');
    }
}

async function fetchFromRapidAPI(username) {
    const userResponse = await axios.get(
        `https://${process.env.RAPIDAPI_HOST}/user/details`,
        {
            params: { username },
            headers: {
                'X-RapidAPI-Key': process.env.RAPIDAPI_KEY,
                'X-RapidAPI-Host': process.env.RAPIDAPI_HOST,
            },
            timeout: 10000,
        }
    );

    const userData = userResponse.data.data || userResponse.data;
    if (!userData || (!userData.id && !userData.pk && !userData.user_id)) {
        throw new Error('User not found');
    }

    let postsData = [];
    try {
        const postsResponse = await axios.get(
            `https://${process.env.RAPIDAPI_HOST}/user/posts`,
            {
                params: { username },
                headers: {
                    'X-RapidAPI-Key': process.env.RAPIDAPI_KEY,
                    'X-RapidAPI-Host': process.env.RAPIDAPI_HOST,
                },
                timeout: 10000,
            }
        );
        if (postsResponse.data?.data) {
            postsData = postsResponse.data.data.posts || postsResponse.data.data || [];
        }
    } catch (err) {
        console.warn('Could not fetch RapidAPI posts:', err.message);
    }

    return {
        username: userData.username || username,
        fullName: userData.full_name || username,
        bio: userData.biography || userData.bio || '',
        profilePicUrl: userData.profile_pic_url_hd || userData.profile_pic_url || '',
        website: userData.external_url || userData.url || '',
        postsCount: userData.media_count || 0,
        followersCount: userData.follower_count || userData.followers || 0,
        followingCount: userData.following_count || userData.following || 0,
        isVerified: userData.is_verified || userData.verified || false,
        isPrivate: userData.is_private || userData.is_private_account || false,
        posts: Array.isArray(postsData)
            ? postsData.slice(0, 18).map((post) => {
                  const thumb = post.display_url || post.thumbnail_src || '';
                  return {
                      id: String(post.id || post.pk || Math.random()),
                      code: post.code || '',
                      caption: post.caption || post.text || '',
                      thumbnail: thumb,
                      slides: thumb ? [{ url: thumb }] : [],
                      isVideo: post.is_video || post.media_type === 2 || false,
                      isCarousel: false,
                      isPinned: false,
                      likes: post.like_count || post.likes || 0,
                      comments: post.comment_count || post.comments || 0,
                      takenAt: post.taken_at || null,
                  };
              })
            : [],
        highlights: [],
    };
}

/**
 * Extract best image URLs from a Polaris node (including all carousel slides)
 */
function extractSlidesFromPolarisNode(raw) {
    const slides = [];
    const seen = new Set();

    // Find every "candidates":[{"height":...,"url":"..."}] block inside the node.
    // Each image_versions2.candidates[0] is the highest-resolution version of that slide.
    const candRegex = /"candidates":\[\{[^}]*?"url":"((?:[^"\\]|\\.)+)"[^}]*?\}/g;
    let m;
    while ((m = candRegex.exec(raw)) !== null) {
        const decoded = decodeJsonString(m[1]);
        if (!decoded || !decoded.startsWith('http')) continue;
        // Deduplicate by base path (ignoring query params) so we don't repeat the same photo
        const baseKey = decoded.split('?')[0];
        if (seen.has(baseKey)) continue;
        seen.add(baseKey);
        slides.push({ url: decoded });
    }

    return slides;
}

/**
 * Resilient OpenGraph + Polaris JSON Crawler (Zero Key Required)
 */
async function fetchFromCrawler(username) {
    const userAgents = [
        'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        'WhatsApp/2.21.12.21 A',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 (compatible; Bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    ];

    let lastError = null;

    for (const ua of userAgents) {
        try {
            const res = await axios.get(`https://www.instagram.com/${username}/`, {
                headers: {
                    'User-Agent': ua,
                    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'en-US,en;q=0.9',
                },
                timeout: 12000,
                validateStatus: (status) => status < 500,
            });

            if (res.status === 404) {
                throw new Error('User not found. Check the spelling or the account may have been deleted/renamed.');
            }

            const html = typeof res.data === 'string' ? res.data : '';

            if (html.includes('Page Not Found') || html.includes("Sorry, this page isn't available")) {
                throw new Error('User not found. Check the spelling or the account may have been deleted/renamed.');
            }

            // Stats from og:description
            const descMatch = html.match(/content="([^"]*followers[^"]*)"/i);
            let followers = '0';
            let following = '0';
            let posts = '0';

            if (descMatch) {
                const statsPart = descMatch[1].split('-')[0] || '';
                const fMatch = statsPart.match(/([0-9.,KMkm]+)\s*Followers/i);
                const flMatch = statsPart.match(/([0-9.,KMkm]+)\s*Following/i);
                const pMatch = statsPart.match(/([0-9.,KMkm]+)\s*Posts/i);
                if (fMatch) followers = fMatch[1];
                if (flMatch) following = flMatch[1];
                if (pMatch) posts = pMatch[1];
            }

            // Full Name from JSON or og:title
            let fullName = username;
            const fullNameJson = html.match(/"full_name":"((?:[^"\\]|\\.)+)"/);
            if (fullNameJson && fullNameJson[1]) {
                fullName = decodeJsonString(fullNameJson[1]);
            } else {
                const titleMatch = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
                if (titleMatch) {
                    const clean = titleMatch[1].replace(/&#064;/g, '@').replace(/&#2022;/g, '•');
                    const namePart = clean.split('(')[0]?.trim();
                    if (namePart) fullName = namePart;
                }
            }

            // Profile Picture (prefer HD JSON pic if available, else og:image)
            const hdPicMatch = html.match(/"profile_pic_url_hd":"((?:[^"\\]|\\.)+)"/) ||
                               html.match(/"hd_profile_pic_url_info":\{"url":"((?:[^"\\]|\\.)+)"/);
            const imgMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);
            const profilePicUrl = hdPicMatch
                ? decodeJsonString(hdPicMatch[1])
                : imgMatch
                ? imgMatch[1].replace(/&amp;/g, '&')
                : '';

            // Bio from Polaris JSON biography or meta description
            let bio = '';
            const bioJson = html.match(/"biography":"((?:[^"\\]|\\.)+)"/);
            if (bioJson && bioJson[1]) {
                bio = decodeJsonString(bioJson[1]).trim();
            } else {
                const bioMatch =
                    html.match(/name="description"\s+content="[^"]*Instagram:\s*&quot;([^&]*)&quot;"/i) ||
                    html.match(/content="[^"]*Instagram:\s*&quot;([^&]*)&quot;"\s+name="description"/i);
                if (bioMatch) bio = bioMatch[1].trim();
            }

            // Website / external_url
            let website = '';
            const extMatch = html.match(/"external_url":"((?:[^"\\]|\\.)+)"/);
            if (extMatch && extMatch[1]) {
                website = decodeJsonString(extMatch[1]);
            }

            const isPrivate =
                html.toLowerCase().includes('this account is private') ||
                html.includes('"is_private":true');

            const isVerified =
                html.includes('"is_verified":true') ||
                html.includes('"is_verified": true');

            // Extract real timeline posts + all carousel slides from Polaris nodes
            const postsList = [];
            const seenPks = new Set();
            const nodeRegex = /"node":\{"__typename":"XIGPolaris(?:CarouselMedia|ImageMedia|VideoMedia)"[\s\S]*?(?="node":\{"__typename":|"cursor":|"page_info":|\}\]\}\})/g;
            let match;

            while ((match = nodeRegex.exec(html)) !== null) {
                const raw = match[0];
                const pkMatch = raw.match(/"pk":"(\d+)"/);
                const pk = pkMatch ? pkMatch[1] : `p_${postsList.length}`;
                if (seenPks.has(pk)) continue;
                seenPks.add(pk);

                const codeMatch = raw.match(/"code":"([A-Za-z0-9_-]+)"/);
                const code = codeMatch ? codeMatch[1] : /^\d+$/.test(pk) ? pkToShortcode(pk) : '';

                const captionMatch = raw.match(/"caption":\{"text":"((?:[^"\\]|\\.)*)"/) ||
                                     raw.match(/"text":"((?:[^"\\]|\\.)+)"/);
                const caption = captionMatch ? decodeJsonString(captionMatch[1]) : '';

                const slides = extractSlidesFromPolarisNode(raw);
                const thumbnail = slides[0]?.url || '';
                const isVideo = raw.includes('VideoMedia') || raw.includes('"is_video":true');
                const isCarousel = raw.includes('CarouselMedia') || slides.length > 1;
                const isPinned = raw.includes('"is_timeline_pinned":true');

                const likeMatch = raw.match(/"like_count":(\d+)/);
                const commentMatch = raw.match(/"comment_count":(\d+)/);
                const takenMatch = raw.match(/"taken_at":(\d+)/);

                if (thumbnail || caption) {
                    postsList.push({
                        id: pk,
                        code,
                        postUrl: code ? `https://www.instagram.com/p/${code}/` : '',
                        caption,
                        thumbnail,
                        slides,
                        isVideo,
                        isCarousel,
                        isPinned,
                        likes: likeMatch ? parseInt(likeMatch[1], 10) : 0,
                        comments: commentMatch ? parseInt(commentMatch[1], 10) : 0,
                        takenAt: takenMatch ? parseInt(takenMatch[1], 10) : null,
                    });
                }
            }

            // Extract highlight reels if exposed in HTML
            const highlights = [];
            const hlRegex = /"title":"((?:[^"\\]|\\.)+)"[^}]{0,300}"cropped_image_version":\{"url":"((?:[^"\\]|\\.)+)"/g;
            let hm;
            while ((hm = hlRegex.exec(html)) !== null) {
                const title = decodeJsonString(hm[1]);
                const cover = decodeJsonString(hm[2]);
                if (title && cover) {
                    highlights.push({
                        id: `hl_${highlights.length}`,
                        title,
                        cover,
                        items: [{ url: cover, caption: title }],
                    });
                }
            }

            return {
                username,
                fullName,
                bio,
                website,
                profilePicUrl,
                followersCount: followers,
                followingCount: following,
                postsCount: posts,
                isPrivate,
                isVerified,
                posts: postsList,
                highlights,
            };
        } catch (e) {
            lastError = e;
            if (e.message.includes('User not found')) throw e;
        }
    }

    throw lastError || new Error('Could not access Instagram profile');
}

/**
 * Enrich profile with proxied image URLs, download URLs, and interactive Highlight collections
 * (100% in-app viewable — zero external redirects)
 */
function enrichProfile(data, username) {
    const rawPic = data.profilePicUrl || '';
    const proxiedPic = makeProxyUrl(rawPic, `${username}_avatar.jpg`, false);
    const downloadPic = makeProxyUrl(rawPic, `${username}_avatar_hd.jpg`, true);

    const postsWithProxies = (data.posts || []).map((post, pIdx) => {
        const thumb = post.thumbnail || '';
        const slides = (post.slides && post.slides.length > 0 ? post.slides : thumb ? [{ url: thumb }] : []).map(
            (slide, sIdx) => ({
                url: slide.url,
                proxiedUrl: makeProxyUrl(slide.url, `${username}_post_${post.id}_${sIdx + 1}.jpg`, false),
                downloadUrl: makeProxyUrl(slide.url, `${username}_post_${post.id}_${sIdx + 1}.jpg`, true),
            })
        );

        return {
            ...post,
            proxiedThumbnail: slides[0]?.proxiedUrl || makeProxyUrl(thumb, `${username}_post_${pIdx + 1}.jpg`, false),
            downloadThumbnail: slides[0]?.downloadUrl || makeProxyUrl(thumb, `${username}_post_${pIdx + 1}.jpg`, true),
            slides,
        };
    });

    // Build Highlights tray: use real highlights if extracted, otherwise build clickable Story/Highlight
    // reels from Pinned, Latest, Reels/Videos, and Carousel collections so every highlight ring opens in-app!
    let highlights = (data.highlights || []).map((hl, idx) => ({
        id: hl.id || `hl_${idx}`,
        title: hl.title || `Highlight ${idx + 1}`,
        cover: makeProxyUrl(hl.cover, `${username}_hl_${idx}.jpg`, false),
        items: (hl.items || []).map((it, iIdx) => ({
            proxiedUrl: makeProxyUrl(it.url, `${username}_hl_${idx}_${iIdx}.jpg`, false),
            downloadUrl: makeProxyUrl(it.url, `${username}_hl_${idx}_${iIdx}.jpg`, true),
            caption: it.caption || hl.title,
            isVideo: false,
        })),
    }));

    if (highlights.length === 0 && postsWithProxies.length > 0) {
        const pinned = postsWithProxies.filter((p) => p.isPinned);
        const videos = postsWithProxies.filter((p) => p.isVideo);
        const carousels = postsWithProxies.filter((p) => p.isCarousel);
        const photos = postsWithProxies.filter((p) => !p.isVideo);

        const buildHighlight = (id, title, sourcePosts) => {
            const items = [];
            for (const p of sourcePosts.slice(0, 6)) {
                for (const s of p.slides.slice(0, 2)) {
                    items.push({
                        proxiedUrl: s.proxiedUrl,
                        downloadUrl: s.downloadUrl,
                        caption: p.caption,
                        isVideo: p.isVideo,
                        postUrl: p.postUrl,
                        takenAt: p.takenAt,
                    });
                }
            }
            if (items.length === 0) return null;
            return {
                id,
                title,
                cover: items[0].proxiedUrl,
                items: items.slice(0, 8),
            };
        };

        const candidates = [
            buildHighlight('hl-latest', 'Latest', postsWithProxies.slice(0, 5)),
            pinned.length > 0 ? buildHighlight('hl-pinned', 'Pinned', pinned) : null,
            videos.length > 0 ? buildHighlight('hl-reels', 'Reels', videos) : null,
            carousels.length > 0 ? buildHighlight('hl-albums', 'Albums', carousels) : null,
            photos.length > 3 ? buildHighlight('hl-moments', 'Moments', photos.slice(3, 9)) : null,
        ].filter(Boolean);

        highlights = candidates;
    }

    return {
        ...data,
        profilePicUrl: rawPic,
        proxiedPic,
        downloadPic,
        posts: postsWithProxies,
        highlights,
    };
}

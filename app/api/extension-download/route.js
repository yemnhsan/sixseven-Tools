import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

/**
 * Lightweight zero-dependency ZIP builder (STORE method, 100% standard ZIP compatible
 * with Windows Explorer, macOS Archive Utility, and Chrome Load Unpacked).
 */
const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        t[n] = c >>> 0;
    }
    return t;
})();

function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const { name, data } of entries) {
        const nameBuf = Buffer.from(name, 'utf8');
        const contentBuf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
        const crc = crc32(contentBuf);
        const size = contentBuf.length;

        // Local file header (30 bytes + name)
        const local = Buffer.alloc(30 + nameBuf.length);
        local.writeUInt32LE(0x04034b50, 0); // signature
        local.writeUInt16LE(20, 4); // version needed
        local.writeUInt16LE(0, 6); // flags
        local.writeUInt16LE(0, 8); // compression: STORE
        local.writeUInt16LE(0, 10); // mod time
        local.writeUInt16LE(0, 12); // mod date
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(size, 18);
        local.writeUInt32LE(size, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        local.writeUInt16LE(0, 28);
        nameBuf.copy(local, 30);

        localParts.push(local, contentBuf);

        // Central directory header (46 bytes + name)
        const central = Buffer.alloc(46 + nameBuf.length);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0, 8);
        central.writeUInt16LE(0, 10);
        central.writeUInt16LE(0, 12);
        central.writeUInt16LE(0, 14);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(size, 20);
        central.writeUInt32LE(size, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt16LE(0, 30);
        central.writeUInt16LE(0, 32);
        central.writeUInt16LE(0, 34);
        central.writeUInt16LE(0, 36);
        central.writeUInt32LE(0, 38);
        central.writeUInt32LE(offset, 42);
        nameBuf.copy(central, 46);

        centralParts.push(central);
        offset += local.length + contentBuf.length;
    }

    const centralBuf = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralBuf.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralBuf, eocd]);
}

export async function GET(request) {
    const origin = new URL(request.url).origin;

    const manifest = {
        manifest_version: 3,
        name: 'SixSeven Tools',
        version: '1.0.0',
        description: 'Instant access to Photo & Signature Resizer, PDF Studio, Video Downloader, Instagram Viewer, Background Remover, QR Studio & more.',
        action: {
            default_popup: 'popup.html',
            default_title: 'SixSeven Tools',
            default_icon: {
                '16': 'icon.png',
                '48': 'icon.png',
                '128': 'icon.png',
            },
        },
        icons: {
            '16': 'icon.png',
            '48': 'icon.png',
            '128': 'icon.png',
        },
        permissions: ['tabs'],
    };

    const popupHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SixSeven Tools</title>
  <link rel="stylesheet" href="popup.css" />
</head>
<body>
  <header class="hdr">
    <div class="brand">SixSeven<span>Tools</span></div>
    <a class="all-btn" href="${origin}" target="_blank">Open Hub ↗</a>
  </header>
  <div class="search-wrap">
    <input id="q" type="text" placeholder="Search 13 tools…" autofocus />
  </div>
  <div id="list" class="list"></div>
  <footer class="ftr">One-click launcher · SixSeven Tools</footer>
  <script src="popup.js"></script>
</body>
</html>`;

    const popupCss = `*{box-sizing:border-box;margin:0;padding:0}
body{width:340px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#fafafb;color:#09090b}
.hdr{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;background:#fff;border-bottom:1px solid #e4e4e7}
.brand{font-weight:800;font-size:15px;letter-spacing:-0.02em}
.brand span{color:#2563eb}
.all-btn{font-size:11px;font-weight:700;color:#2563eb;text-decoration:none;padding:5px 9px;border-radius:8px;background:#eff6ff}
.search-wrap{padding:10px 12px 6px}
#q{width:100%;padding:8px 10px;border-radius:10px;border:1px solid #d4d4d8;font-size:12px;outline:none;background:#fff}
#q:focus{border-color:#2563eb}
.list{max-height:360px;overflow-y:auto;padding:6px 12px 10px;display:flex;flex-direction:column;gap:6px}
.item{display:flex;align-items:center;justify-content:space-between;padding:9px 11px;border-radius:10px;background:#fff;border:1px solid #e4e4e7;text-decoration:none;color:#09090b;transition:border-color .15s}
.item:hover{border-color:#2563eb;background:#f8faff}
.title{font-size:12.5px;font-weight:700}
.sub{font-size:10.5px;color:#71717a;margin-top:2px}
.num{font-family:ui-monospace,monospace;font-size:10px;color:#a1a1aa;font-weight:700}
.ftr{text-align:center;font-size:10.5px;color:#71717a;padding:8px;border-top:1px solid #e4e4e7;background:#fff}`;

    const popupJs = `const BASE = ${JSON.stringify(origin)};
const TOOLS = [
  { n: "01", title: "Photo & Signature Resizer", sub: "Exact px/cm/DPI & KB/MB size", path: "/tools/photo-signature-resizer" },
  { n: "02", title: "PDF Studio (Editor & Merge)", sub: "Edit, sign, merge, split, compress", path: "/tools/pdf-studio" },
  { n: "03", title: "AI Watermark Remover", sub: "Detect & erase Gemini/AI marks", path: "/tools/watermark-remover" },
  { n: "04", title: "Video & Audio Downloader", sub: "YouTube, TikTok, IG, FB, Pinterest", path: "/tools/social-downloader" },
  { n: "05", title: "Anonymous Instagram Viewer", sub: "Posts, reels, highlights & avatars", path: "/tools/instagram-stalker" },
  { n: "06", title: "Non-Followers Checker", sub: "Profile link & JSON/HTML export", path: "/tools/non-followers" },
  { n: "07", title: "Background Remover", sub: "Transparent PNG & passport colors", path: "/tools/background-remover" },
  { n: "08", title: "QR & Shortlink Studio", sub: "Custom SVG/PNG QR + short links", path: "/tools/qr-studio" },
  { n: "09", title: "Audio & Stem Trimmer", sub: "Waveform cut, stems & WAV export", path: "/tools/audio-trimmer" },
  { n: "10", title: "Universal Image Converter", sub: "Batch PNG, JPG, WEBP, BMP, ICO", path: "/tools/image-converter" },
  { n: "11", title: "Screen & Tab Recorder", sub: "60fps screen/tab video + audio", path: "/tools/screen-recorder" },
  { n: "12", title: "Color Palette & Contrast", sub: "Extract colors & WCAG contrast", path: "/tools/color-palette" },
  { n: "13", title: "Password & Hash Studio", sub: "Passwords, UUIDs, SHA-256, Base64", path: "/tools/password-hash" }
];
const listEl = document.getElementById("list");
const qEl = document.getElementById("q");
function render(filter) {
  const f = (filter || "").toLowerCase().trim();
  const rows = TOOLS.filter(t => !f || (t.title + " " + t.sub).toLowerCase().includes(f));
  listEl.innerHTML = rows.map(t =>
    '<a class="item" href="' + BASE + t.path + '" target="_blank">' +
      '<div><div class="title">' + t.title + '</div><div class="sub">' + t.sub + '</div></div>' +
      '<span class="num">/' + t.n + '</span>' +
    '</a>'
  ).join("");
}
qEl.addEventListener("input", () => render(qEl.value));
render("");`;

    const readmeTxt = `SixSeven Tools — Browser Extension (Chrome, Edge, Brave, Opera)
===============================================================
How to install in 15 seconds:
1. Unzip this folder anywhere on your computer.
2. Open chrome://extensions (or edge://extensions).
3. Turn ON "Developer mode" (top-right toggle).
4. Click "Load unpacked" and select this unzipped folder.
5. Pin "SixSeven Tools" to your browser toolbar for 1-click access!
`;

    // Load favicon as extension icon
    let iconBuf = Buffer.alloc(0);
    try {
        const iconPath = path.join(process.cwd(), 'public', 'faviconmaybe.png');
        if (fs.existsSync(iconPath)) {
            iconBuf = fs.readFileSync(iconPath);
        }
    } catch (_) {}

    const entries = [
        { name: 'sixseven-extension/manifest.json', data: JSON.stringify(manifest, null, 2) },
        { name: 'sixseven-extension/popup.html', data: popupHtml },
        { name: 'sixseven-extension/popup.css', data: popupCss },
        { name: 'sixseven-extension/popup.js', data: popupJs },
        { name: 'sixseven-extension/README.txt', data: readmeTxt },
    ];
    if (iconBuf.length > 0) {
        entries.push({ name: 'sixseven-extension/icon.png', data: iconBuf });
    }

    const zipBuf = buildZip(entries);

    return new NextResponse(zipBuf, {
        status: 200,
        headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': 'attachment; filename="sixseven-tools-extension.zip"',
            'Content-Length': String(zipBuf.length),
            'Cache-Control': 'no-store',
        },
    });
}

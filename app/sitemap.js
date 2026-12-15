import { TOOLS_REGISTRY } from '@/lib/tools-registry';

export default function sitemap() {
    const base = 'https://sixseven.feehab.dev';
    const now = new Date();

    return [
        {
            url: base,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 1,
        },
        ...TOOLS_REGISTRY.map((tool) => ({
            url: `${base}${tool.href}`,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 0.85,
        })),
    ];
}

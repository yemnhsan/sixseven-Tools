import './globals.css';
import { LanguageProvider } from '@/contexts/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import GlobalClickLoader from '@/components/GlobalClickLoader';
import DownloadProgressToast from '@/components/DownloadProgressToast';
import ExtensionPrompt from '@/components/ExtensionPrompt';

export const metadata = {
    metadataBase: new URL('https://sixseven.feehab.dev'),
    title: {
        default: 'SixSeven Tools',
        template: '%s — SixSeven Tools',
    },
    description:
        'Free browser utilities for resizing photos & signatures, editing & merging PDFs, downloading social media videos, removing backgrounds & watermarks, recording screen/audio, and generating QR codes.',
    alternates: {
        canonical: 'https://sixseven.feehab.dev',
    },
    openGraph: {
        type: 'website',
        url: 'https://sixseven.feehab.dev',
        siteName: 'SixSeven Tools',
        title: 'SixSeven Tools',
        description:
            'Free everyday web utilities for images, PDFs, media downloads, Instagram, audio, and code — no sign-up required.',
    },
    twitter: {
        card: 'summary_large_image',
        title: 'SixSeven Tools',
        description:
            'Free everyday web utilities for images, PDFs, media downloads, Instagram, audio, and code.',
    },
    icons: {
        icon: '/faviconmaybe.png',
        shortcut: '/faviconmaybe.png',
        apple: '/faviconmaybe.png',
    },
};

export default function RootLayout({ children }) {
    return (
        <html lang="en">
            <head>
                <link rel="preconnect" href="https://fonts.googleapis.com" />
                <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
                <link
                    rel="stylesheet"
                    href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
                />
            </head>
            <body className="antialiased">
                <LanguageProvider>
                    <GlobalClickLoader />
                    <DownloadProgressToast />
                    <ExtensionPrompt />
                    <div className="min-h-screen flex flex-col">
                        <Header />
                        <main className="flex-grow">
                            {children}
                        </main>
                        <Footer />
                    </div>
                </LanguageProvider>
            </body>
        </html>
    );
}

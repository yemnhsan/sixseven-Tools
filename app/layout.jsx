import { Inter, Space_Grotesk, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { LanguageProvider } from '@/contexts/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import GlobalClickLoader from '@/components/GlobalClickLoader';
import DownloadProgressToast from '@/components/DownloadProgressToast';
import ExtensionPrompt from '@/components/ExtensionPrompt';

const inter = Inter({
    subsets: ['latin'],
    variable: '--font-inter',
    display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
    subsets: ['latin'],
    weight: ['500', '600', '700'],
    variable: '--font-display',
    display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
    subsets: ['latin'],
    weight: ['500', '600', '700'],
    variable: '--font-mono',
    display: 'swap',
});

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
        <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}>
            <body className={`${inter.className} antialiased`}>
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

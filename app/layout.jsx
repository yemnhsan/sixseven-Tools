import { Inter, Space_Grotesk, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { LanguageProvider } from '@/contexts/LanguageContext';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import GlobalClickLoader from '@/components/GlobalClickLoader';
import DownloadProgressToast from '@/components/DownloadProgressToast';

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
    title: 'SixSeven Tools (67) — Weird name. Seriously sharp web utilities.',
    description:
        'Fast, privacy-first web utilities: resize photos & signatures to exact KB/MB, remove watermarks, download social media videos, and inspect Instagram — zero sign-up required.',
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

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
    title: 'SixSeven Tools — Smart Everyday Web Utilities',
    description:
        'Fast, everyday web utilities: resize photos & signatures, edit & merge PDFs, remove watermarks & backgrounds, download social media videos, generate QR codes, and more.',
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

import { Geist, Geist_Mono } from "next/font/google";
import "imagehover.css/css/imagehover.min.css";
import "./globals.css";
import SmoothScroll from "./components/SmoothScroll";

// Etiqueta de Google de la propiedad GA4 (formato nuevo con prefijo GTM-).
const GOOGLE_TAG_ID = "GTM-MGK4H92G";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  metadataBase: new URL("https://abrahamstudio.calendarhit.com"),
  title: "Abraham Studio | Barbería y estética masculina",
  description: "En Abraham Studio, encontrarás la comunidad necesaria para ayudarte a lucir y sentirte en tu mejor momento.",
  keywords: "barbería, estética, abraham studio, cortes, cuidado, barbero, afeitado, estilo, masculina, masculino",
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "Abraham Studio | Barbería y estética masculina",
    description: "En Abraham Studio, encontrarás la comunidad necesaria para ayudarte a lucir y sentirte en tu mejor momento.",
    url: "https://abrahamstudio.calendarhit.com/",
    siteName: "Abraham Studio | Barbería y estética masculina",
    images: [
      {
        url: "/og-cover.jpg", 
        width: 1200,
        height: 700,
        alt: "Abraham Barber Shop"
      }
    ],
    locale: "es_ES",
    type: "website"
  },
  alternates: {
    canonical: "https://abrahamstudio.calendarhit.com/"
  }
};

  const schemaData = {
    "@context": "https://schema.org",
    "@type": "BarberShop",
    "name": "Abraham Studio | Barbería y estética masculina",
    "image": "https://abrahamstudio.calendarhit.com/og-cover.jpg", 
    "url": "https://abrahamstudio.calendarhit.com/",
    "telephone": "+50684249981",       
    "address": {
      "@type": "PostalAddress",
      "streetAddress": "San Rafael",
      "addressLocality": "Escazú",
      "addressRegion": "San Jose",
      "addressCountry": "Costa Rica"
    },
    "openingHours": "Mo-Fr 08:00-21:00",    
    "priceRange": "$$",
    "sameAs": [
      "https://www.facebook.com/abraham.corelladuran.5/",
      "https://www.instagram.com/abraham_corella/#"
    ]
  };


export default function RootLayout({ children }) {
  return (
    <html lang="es">
    <head>
      {/* Etiqueta de Google (GA4) */}
      <script async src={`https://www.googletagmanager.com/gtm.js?id=${GOOGLE_TAG_ID}`}></script>
      <script
        dangerouslySetInnerHTML={{
          __html: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`,
        }}
      />
    </head>
    <script src="https://static.elfsight.com/platform/platform.js" async></script>
    <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
      <SmoothScroll />
      {children}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaData) }}
      />
    </body>
  </html>
);
}

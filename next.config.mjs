/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  poweredByHeader: false,
  // Con output: 'export' no hay optimizador de imágenes en el servidor: las imágenes se optimizan a mano en public/.
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default nextConfig;

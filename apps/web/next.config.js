/** @type {import('next').NextConfig} */
// Exportação estática: a Cloudflare serve os arquivos de apps/web/out
// e a API roda no Worker (worker/index.ts) no mesmo domínio, em /api/*.
const nextConfig = {
  reactStrictMode: true,
  output: 'export',
  images: { unoptimized: true }
};

module.exports = nextConfig;

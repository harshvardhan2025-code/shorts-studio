/** @type {import('next').NextConfig} */
export default {
  // The shared packages live outside apps/web and are consumed as TypeScript source.
  experimental: { externalDir: true },
  // pdfkit reads its font files from disk at runtime, so it must not be bundled.
  serverExternalPackages: ['pdfkit', 'postgres'],
}

/**
 * output: 'export' genera una Single Page Application estática (carpeta out/):
 * no hay servidor Next.js en producción ni rutas de API en la capa de presentación.
 * Toda la lógica y el token de json.pe viven en el backend Express (arquitectura por capas).
 */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  reactStrictMode: true,
};

export default nextConfig;

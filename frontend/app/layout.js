import './globals.css';
import Encabezado from '@/components/Encabezado';

export const metadata = {
  title: 'Tu Tienda Agropecuaria de Confianza',
  description: 'Sistema web para una tienda agropecuaria: clientes, catálogo, lotes y reservas.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>
        <Encabezado />
        <main className="contenedor principal">{children}</main>
        <footer className="pie">
          <div className="contenedor">Universidad Nacional Agraria de la Selva · Construcción de Software · 2026</div>
        </footer>
      </body>
    </html>
  );
}

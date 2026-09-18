import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Console do atendente — UpDown',
  description: 'Fila de chamados, chat e acoes de rede com auditoria.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}

import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: 'Console UpDown',
  description: 'Fila priorizada, campanhas do app, clube, sorteios e auditoria.',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
  },
};

/**
 * Aplica o tema guardado ANTES da primeira pintura. Sem isso, quem escolheu o tema
 * claro vê um clarão escuro a cada troca de página. Escuro é o padrão, como no NOC.
 */
const TEMA_ANTES_DE_PINTAR = `try{var t=localStorage.getItem('updown.console.tema');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: TEMA_ANTES_DE_PINTAR }} />
      </head>
      <body className={`${inter.className} antialiased`}>{children}</body>
    </html>
  );
}

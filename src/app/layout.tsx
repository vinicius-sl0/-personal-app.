import type { Metadata, Viewport } from "next";
import { Barlow, Geist_Mono, Saira } from "next/font/google";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { ToastProvider } from "@/components/ui/toast";
import PwaRegister from "@/components/pwa/pwa-register";

// Tipografia da marca: Saira (larga e esportiva, ecoa o "MARILIA FERREIRA" do logo) em títulos e
// números grandes; Barlow nos textos. A Saira é variável também na largura (eixo wdth), usada
// mais larga só no topo da página inicial.
const saira = Saira({
  variable: "--font-saira",
  subsets: ["latin"],
  axes: ["wdth"],
});

const barlow = Barlow({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Título da aba: "Página · Nome do Personal" (o nome vem de src/lib/brand.ts).
export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: BRAND.tagline,
  // App instalável no iPhone (o manifesto em src/app/manifest.ts cobre Android e computador).
  appleWebApp: { capable: true, title: BRAND.name.split(" ")[0], statusBarStyle: "default" },
};

// Cor da barra do navegador/sistema, acompanhando o tema do aparelho (tokens --surface).
export const viewport: Viewport = {
  // Sem "cover" o iPhone informa 0 em env(safe-area-inset-*) e o rodapé fica sob o indicador de início.
  // Tudo que fica preso embaixo da tela precisa somar env(safe-area-inset-bottom).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${saira.variable} ${barlow.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ToastProvider>{children}</ToastProvider>
        <PwaRegister />
      </body>
    </html>
  );
}

"use client";

import { usePathname } from "next/navigation";

// Transição de entrada das páginas PÚBLICAS (início, login, termos, "Quero ser aluno"...).
// O template é recriado a cada troca de página, então a animação roda de novo sozinha.
// Na área logada (/aluno, /personal) quem anima é o app-shell (ver "TRANSIÇÃO ENTRE PÁGINAS" no
// globals.css) — aqui não anima para não somar dois deslizes.
export default function Template({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const app = pathname.startsWith("/aluno") || pathname.startsWith("/personal");
  return <div className={`flex flex-1 flex-col ${app ? "" : "animate-page-in"}`}>{children}</div>;
}

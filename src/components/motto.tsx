import { BRAND } from "@/lib/brand";

// Frase motivacional da marca (BRAND.motto), discreta, com o traço laranja da identidade.
// É um <span> em bloco para poder ficar dentro de textos (ex.: descrição do PageHeader).
export default function Motto({ className = "" }: { className?: string }) {
  if (!BRAND.motto) return null;
  return (
    <span className={`block border-l-2 border-brand pl-3 font-display text-sm font-medium italic text-soft sm:text-base ${className}`}>
      “{BRAND.motto}”
    </span>
  );
}

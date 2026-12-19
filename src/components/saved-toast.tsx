"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useToast } from "@/components/ui/toast";

// Aviso depois de um redirecionamento: a action manda para "?salvo=chave", a página mostra a
// mensagem daquela chave e limpa o endereço (recarregar não repete o aviso).
export function SavedToast({ messages }: { messages: Record<string, string> }) {
  const key = useSearchParams().get("salvo");
  const pathname = usePathname();
  const toast = useToast();
  const latest = useRef({ messages, toast });
  useEffect(() => {
    latest.current = { messages, toast };
  });
  useEffect(() => {
    if (!key) return;
    const message = latest.current.messages[key];
    if (message) latest.current.toast.success(message);
    window.history.replaceState(null, "", pathname);
  }, [key, pathname]);
  return null;
}

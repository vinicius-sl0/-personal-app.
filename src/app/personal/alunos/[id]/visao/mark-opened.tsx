"use client";

import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/toast";
import { celebrate } from "@/lib/celebrate";
import { markStudentViewOpened } from "@/lib/onboarding-actions";

// Conclui o último passo do guia na primeira vez que a visão do aluno é aberta.
export default function MarkOpened() {
  const toast = useToast();
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    markStudentViewOpened()
      .then(({ finished }) => {
        if (!finished) return;
        celebrate("pequeno");
        toast.success("Tudo pronto! Você concluiu o guia.");
      })
      .catch(() => {}); // só o guia depende disso; a página continua útil
  }, [toast]);
  return null;
}

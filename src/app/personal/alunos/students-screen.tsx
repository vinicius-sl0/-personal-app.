"use client";

import { useState } from "react";
import { UserPlus, X } from "lucide-react";
import InviteLink from "@/components/invite-link";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { celebrate } from "@/lib/celebrate";
import { btnPrimaryCls } from "@/lib/ui";
import StudentForm, { type CreatedStudent } from "./novo/student-form";
import StudentsBrowser, { type StudentRow } from "./students-browser";

// Lista de alunos + cadastro em folha. Ao criar: a folha fecha, caem os confetes, o cartão novo
// aparece destacado e o link de convite fica no topo (ele só é mostrado uma vez).
export default function StudentsScreen({ students, startOpen }: { students: StudentRow[]; startOpen: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(startOpen);
  const [formKey, setFormKey] = useState(0);
  const [created, setCreated] = useState<CreatedStudent | null>(null);

  function close() {
    setOpen(false);
    // Tira o "?novo=1" do endereço, para recarregar a página não abrir o cadastro de novo.
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }

  function onCreated(student: CreatedStudent) {
    close();
    setCreated(student);
    setFormKey((k) => k + 1); // formulário limpo para o próximo cadastro
    setTimeout(() => {
      celebrate();
      toast.success("Aluno criado!");
    }, 150);
  }

  const newButton = (
    <button type="button" data-tour="novo-aluno" onClick={() => setOpen(true)} className={`${btnPrimaryCls} !h-11 !w-auto px-5 text-sm`}>
      <UserPlus aria-hidden className="size-4" /> Novo aluno
    </button>
  );

  return (
    <div>
      <PageHeader title="Seus alunos" description="Busque, filtre e acompanhe cada aluno." actions={newButton} />

      {created && (
        <div className="relative mb-4 animate-slide-up">
          <InviteLink key={created.id} url={created.inviteUrl} name={created.name} />
          <button
            type="button"
            onClick={() => setCreated(null)}
            aria-label="Fechar o link de convite"
            className="absolute right-2 top-2 grid size-9 place-items-center rounded-lg text-muted hover:text-ink"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      )}

      <StudentsBrowser
        key={created?.id ?? "lista"} // volta para "Todos" sem busca, senão o aluno novo poderia ficar escondido
        students={students}
        highlightId={created?.id}
        onCreate={() => setOpen(true)}
      />

      <Modal open={open} onClose={close} title="Novo aluno">
        <StudentForm key={formKey} onCreated={onCreated} />
      </Modal>
    </div>
  );
}

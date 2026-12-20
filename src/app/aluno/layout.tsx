import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { unreadCounts } from "@/lib/notification-data";
import { NotificationCountsProvider } from "@/components/notification-badges";
import AppShell, { type NavItem } from "@/components/app-shell";

export default async function AlunoLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireRole("aluno");
  const counts = await unreadCounts(await createClient(), profile.id);

  const nav: NavItem[] = [
    { label: "Início", href: "/aluno", icon: "home" },
    { label: "Meu treino", href: "/aluno/treinos", icon: "dumbbell" },
    { label: "Avaliação", href: "/aluno/avaliacoes", icon: "ruler" },
    { label: "Evolução", href: "/aluno/evolucao", icon: "evolution" },
    { label: "Nutrição", href: "/aluno/nutricao", icon: "nutrition" },
    { label: "Feedback semanal", href: "/aluno/feedback", icon: "feedback" },
    { label: "Mensagens", href: "/aluno/mensagens", icon: "messages", messagesDot: true },
    { label: "Perfil", href: "/aluno/perfil", icon: "user" },
  ];

  // Abas do rodapé no celular; o resto (Avaliação, Feedback, Perfil) continua no menu ☰.
  const tabs: NavItem[] = [
    { label: "Início", href: "/aluno", icon: "home" },
    { label: "Treino", href: "/aluno/treinos", icon: "dumbbell" },
    { label: "Alimentação", href: "/aluno/nutricao", icon: "nutrition" },
    { label: "Evolução", href: "/aluno/evolucao", icon: "evolution" },
    { label: "Chat", href: "/aluno/mensagens", icon: "messages", messagesDot: true },
  ];

  return (
    <NotificationCountsProvider userId={profile.id} initial={counts}>
      <AppShell
        items={nav}
        tabs={tabs}
        userName={profile.full_name}
        roleLabel="Aluno"
        homeHref="/aluno"
        notificationsHref="/aluno/notificacoes"
      >
        {children}
      </AppShell>
    </NotificationCountsProvider>
  );
}

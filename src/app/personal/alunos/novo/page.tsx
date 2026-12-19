import { redirect } from "next/navigation";

// O cadastro agora abre numa folha por cima da lista. O endereço antigo continua valendo.
export default function NovoAlunoPage() {
  redirect("/personal/alunos?novo=1");
}

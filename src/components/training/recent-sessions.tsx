import { History } from "lucide-react";
import { formatMinutes } from "@/lib/calories";
import type { RecentSession } from "@/lib/training-overview";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const int = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const fmtDay = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return {
    date: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" }).replace(".", ""),
    weekday: d.toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", ""),
  };
};

// Diário de treinos: últimas sessões com duração, séries, volume e calorias estimadas.
export default function RecentSessions({ sessions, action }: { sessions: RecentSession[]; action?: React.ReactNode }) {
  return (
    <Card padded={false} className="overflow-hidden">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <CardHeader icon={<History className="size-4" />} title="Últimos treinos" description="Do check-in ao check-out" action={action} />
      </div>
      {sessions.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-muted">Os treinos aparecem aqui depois do primeiro check-in.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-y border-line bg-subtle/60 text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium sm:pl-5">Data</th>
                <th scope="col" className="px-3 py-2 font-medium">Treino</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Duração</th>
                <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">Séries</th>
                <th scope="col" className="hidden px-3 py-2 text-right font-medium md:table-cell">Volume</th>
                <th scope="col" className="px-4 py-2 text-right font-medium sm:pr-5">kcal ≈</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sessions.map((s) => {
                const d = fmtDay(s.date);
                return (
                  <tr key={s.id} className="transition-colors hover:bg-subtle/50">
                    <td className="whitespace-nowrap py-3 pl-4 pr-2 sm:px-4 sm:pl-5">
                      <span className="font-medium tabular-nums">{d.date}</span>
                      <span className="ml-1.5 hidden text-xs capitalize text-muted sm:inline">{d.weekday}</span>
                    </td>
                    <td className="max-w-[7.5rem] px-3 py-3 sm:max-w-[16rem]">
                      <span className="block truncate">{s.name}</span>
                      {s.status === "em_andamento" && (
                        <Badge tone="info" dot>
                          Sem check-out
                        </Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums sm:px-3">{s.minutes !== null ? formatMinutes(s.minutes) : "—"}</td>
                    <td className="hidden px-3 py-3 text-right tabular-nums sm:table-cell">{s.sets || "—"}</td>
                    <td className="hidden whitespace-nowrap px-3 py-3 text-right tabular-nums md:table-cell">{s.volumeKg > 0 ? `${int.format(s.volumeKg)} kg` : "—"}</td>
                    <td className="px-4 py-3 text-right tabular-nums sm:pr-5">{s.kcal !== null ? int.format(Math.round(s.kcal)) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

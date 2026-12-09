import { usuarioAtual } from "@/auth";
import { db } from "@/db";
import { dataBR } from "@/lib/datas";
import { escopoDe } from "@/lib/faltas";
import { pode } from "@/lib/permissoes";
import {
  frequencia,
  periodoDe,
  registrarExportacao,
  relatorioAlunos,
  relatorioFisio,
  relatorioPlataformas,
  relatorioWhatsapp,
} from "@/lib/relatorios-gerais";
import { paraCsv } from "@/lib/relatorios";
import { MODELOS, type TipoMensagem } from "@/lib/whatsapp";

const pct = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

// CSV dos relatórios. Só admin; cada download fica registrado (sai do sistema com nome de cliente).
export async function GET(req: Request) {
  const eu = await usuarioAtual();
  if (!eu) return new Response(null, { status: 401 });
  if (!pode(eu.papeis, "financeiro:ver")) return new Response(null, { status: 403 });
  const url = new URL(req.url);
  const aba = url.searchParams.get("aba") ?? "";
  const p = periodoDe(url.searchParams.get("de"), url.searchParams.get("ate"));
  const escopo = escopoDe(eu);
  let csv: string;
  if (aba === "frequencia") {
    const f = (await frequencia(db, escopo, p))!;
    const linhas = (tipo: string, ls: typeof f.porAluno) => ls.map((l) => [tipo, l.nome, l.presentes, l.faltas, l.justificadas, pct(l.taxaPresenca)]);
    csv = paraCsv(
      ["Agrupado por", "Nome", "Presenças", "Faltas", "Faltas com aviso", "Presença (%)"],
      [...linhas("Turma", f.porTurma), ...linhas("Horário", f.porHorario), ...linhas("Aluna", f.porAluno)].map((l) => l.map(String)),
    );
  } else if (aba === "fisio") {
    const r = (await relatorioFisio(db, escopo, p))!;
    csv = paraCsv(
      ["Profissional", "Agendados", "Realizados", "Faltas", "Cancelados", "Taxa de falta (%)"],
      r.porProfissional.map((x) => [x.nome, x.agendados, x.realizados, x.faltas, x.cancelados, pct(x.taxaFalta)].map(String)),
    );
  } else if (aba === "alunos") {
    const r = await relatorioAlunos(db, p);
    csv = paraCsv(
      ["Movimento", "Aluna", "Data"],
      [...r.novos.map((x) => ["Entrou", x.nome, dataBR(x.inicio)]), ...r.saidas.map((x) => ["Saiu", x.nome, dataBR(x.fim)])],
    );
  } else if (aba === "plataformas") {
    const ls = await relatorioPlataformas(db, p);
    csv = paraCsv(["Plataforma", "Aluna", "Check-ins", "Validados"], ls.map((l) => [l.plataforma, l.nome, String(l.checkins), String(l.validados)]));
  } else if (aba === "whatsapp") {
    const w = await relatorioWhatsapp(db, p);
    csv = paraCsv(
      ["Tipo", "Enviadas", "Falharam"],
      w.porTipo.map((x) => [MODELOS[x.tipo as TipoMensagem]?.rotulo ?? x.tipo, String(x.enviadas), String(x.falharam)]),
    );
  } else return new Response("Relatório inválido", { status: 400 });
  await registrarExportacao(db, eu.id, aba, p);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="relatorio-${aba}-${p.de}-a-${p.ate}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

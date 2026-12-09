import { usuarioAtual } from "@/auth";
import { db } from "@/db";
import { listarCobrancas, listarPagamentos, ROTULO_CENTRO, ROTULO_FORMA_RECEBIMENTO, ROTULO_ORIGEM, ROTULO_STATUS_COBRANCA, type Centro, type FormaRecebimento, type Origem } from "@/lib/cobrancas";
import { dataBR } from "@/lib/datas";
import { listarDespesas } from "@/lib/despesas";
import { pode } from "@/lib/permissoes";
import { limitesDoMes, paraCsv, valorCsv } from "@/lib/relatorios";

// CSV do mês para o contador. Só admin (financeiro:ver).
export async function GET(req: Request) {
  const eu = await usuarioAtual();
  if (!eu) return new Response(null, { status: 401 });
  if (!pode(eu.papeis, "financeiro:ver")) return new Response(null, { status: 403 });
  const url = new URL(req.url);
  const mes = url.searchParams.get("mes") ?? "";
  const tipo = url.searchParams.get("tipo");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return new Response("Mês inválido", { status: 400 });
  const { de, ate } = limitesDoMes(mes);
  let csv: string;
  if (tipo === "pagamentos") {
    const ps = await listarPagamentos(db, { de, ate });
    csv = paraCsv(
      ["Data", "Cliente", "Valor", "Forma", "Referente a", "Estornado", "Motivo do estorno"],
      ps.map((p) => [dataBR(p.data), p.clienteNome, valorCsv(p.valorCentavos), ROTULO_FORMA_RECEBIMENTO[p.forma as FormaRecebimento], p.cobrancas.map((c) => c.descricao).join(" | "), p.estornadoEm ? "sim" : "não", p.motivoEstorno ?? ""]),
    );
  } else if (tipo === "cobrancas") {
    const cs = await listarCobrancas(db, { de, ate, limite: 10000 });
    csv = paraCsv(
      ["Vencimento", "Cliente", "Descrição", "Origem", "Centro de custo", "Valor", "Desconto", "Pago", "Saldo", "Situação"],
      cs.map((c) => [dataBR(c.vencimento), c.clienteNome, c.descricao, ROTULO_ORIGEM[c.origem as Origem], ROTULO_CENTRO[c.centroCusto as Centro], valorCsv(c.valorCentavos), valorCsv(c.descontoCentavos), valorCsv(c.pagoCentavos), valorCsv(c.saldoCentavos), c.atrasada ? "Em atraso" : ROTULO_STATUS_COBRANCA[c.status]]),
    );
  } else if (tipo === "despesas") {
    const ds = await listarDespesas(db, { de, ate });
    csv = paraCsv(
      ["Vencimento", "Descrição", "Categoria", "Centro de custo", "Valor", "Pago em", "Forma", "Situação"],
      ds.map((d) => [dataBR(d.vencimento), d.descricao, d.categoriaNome, ROTULO_CENTRO[d.centroCusto as Centro], valorCsv(d.valorCentavos), d.pagoEm ? dataBR(d.pagoEm) : "", d.forma ? ROTULO_FORMA_RECEBIMENTO[d.forma as FormaRecebimento] : "", d.situacao.replace("_", " ")]),
    );
  } else return new Response("Tipo inválido", { status: 400 });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${tipo}-${mes}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

import { usuarioAtual } from "@/auth";
import { db } from "@/db";
import { dadosDoCliente, registrarExportacaoCliente } from "@/lib/lgpd";
import { pode } from "@/lib/permissoes";
import { registrarAcesso } from "@/lib/prontuario";
import { semAcento } from "@/lib/texto";

// Cópia de tudo o que o sistema guarda sobre o cliente (direito de acesso do titular). Só admin; fica registrado.
export async function GET(_: Request, ctx: RouteContext<"/clientes/[id]/dados">) {
  const eu = await usuarioAtual();
  if (!eu) return new Response(null, { status: 401 });
  if (!pode(eu.papeis, "usuarios:gerenciar")) return new Response(null, { status: 403 });
  const { id } = await ctx.params;
  const comSaude = pode(eu.papeis, "prontuario:todos");
  const dados = await dadosDoCliente(db, id, { comSaude });
  if (!dados) return new Response(null, { status: 404 });
  await registrarExportacaoCliente(db, eu.id, id);
  if (comSaude) await registrarAcesso(db, eu.id, id);
  const nome = semAcento(dados.cadastro.nome).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "cliente";
  return new Response(JSON.stringify(dados, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="dados-${nome}-${dados.geradoEm.slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}

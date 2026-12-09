import { db } from "@/db";
import { cronAutorizado } from "@/lib/cron";
import { logarErro } from "@/lib/erros-db";
import { gerarContasFixas } from "@/lib/despesas";
import { apiGoogle, sincronizarTodas } from "@/lib/google-agenda";
import { apagarInteressadosAntigos } from "@/lib/interessados";
import { gerarMensalidades } from "@/lib/planos";
import { apiAsaas, asaasConfigurado } from "@/lib/asaas";
import { emitirNotasPendentes } from "@/lib/notas-fiscais";
import { apiEvolution, enviarAvisosCobranca, enviarAvisosPlano } from "@/lib/whatsapp";

// Crontab da VPS, 9h (America/Sao_Paulo): gera as mensalidades que vencem em até 7 dias
// e as contas fixas que vencem em até 30, e manda pelo WhatsApp o aviso de vencimento (3 dias antes)
// e de atraso (1 e 5 dias depois), e o aviso de plano/pacote acabando. Também apaga interessados parados há mais que o prazo (LGPD)
// e leva ao Google Agenda os próximos dias de quem conectou (a janela anda um dia por vez). Idempotente.
export async function POST(req: Request) {
  if (!cronAutorizado(req)) return new Response(null, { status: 401 });
  try {
    const geradas = await gerarMensalidades(db);
    const contasFixas = await gerarContasFixas(db);
    const api = apiEvolution();
    const avisos = await enviarAvisosCobranca(db, api);
    const avisosPlano = await enviarAvisosPlano(db, api);
    const interessadosApagados = await apagarInteressadosAntigos(db);
    const notas = asaasConfigurado() ? await emitirNotasPendentes(db, apiAsaas()) : 0;
    const googleSincronizadas = await sincronizarTodas(db, apiGoogle());
    return Response.json({ geradas, contasFixas, avisos, avisosPlano, interessadosApagados, notas, googleSincronizadas });
  } catch (e) {
    logarErro("Cron de cobranças falhou", e);
    return Response.json({ erro: "falhou" }, { status: 500 });
  }
}

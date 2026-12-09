import { after } from "next/server";
import { db } from "@/db";
import { logarErro } from "./erros-db";
import { apiGoogle, googleConfigurado, sincronizarTodas } from "./google-agenda";

/**
 * Chame em toda ação que muda atendimentos, turmas, horários, feriados ou nome de cliente:
 * depois da resposta, leva as mudanças para o Google Agenda de quem conectou. Sem Google configurado, não faz nada.
 * O cron das 9h repete a sincronização (e anda a janela de dias), então uma falha aqui se corrige sozinha.
 */
export function sincronizarGoogleDepois(): void {
  if (!googleConfigurado()) return;
  after(async () => {
    try {
      await sincronizarTodas(db, apiGoogle());
    } catch (e) {
      logarErro("Google: sincronização depois da ação falhou", e);
    }
  });
}

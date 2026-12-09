import { after } from "next/server";
import { db } from "@/db";
import { apiAsaas, asaasConfigurado } from "./asaas";
import { logarErro } from "./erros-db";
import { emitirNotasPendentes } from "./notas-fiscais";

/** Depois de responder, emite as notas dos pagamentos novos (se ligado). Melhor esforço: o cron das 9h pega o resto. */
export function emitirNotasDepois() {
  if (!asaasConfigurado()) return;
  after(async () => {
    try {
      await emitirNotasPendentes(db, apiAsaas());
    } catch (e) {
      logarErro("Emissão de notas após pagamento falhou", e);
    }
  });
}

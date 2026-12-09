import { createHmac, timingSafeEqual } from "node:crypto";

// Integração com Wellhub (Gympass) e TotalPass. Fica desligada até as credenciais existirem
// nas variáveis de ambiente (a clínica precisa estar credenciada como parceira de cada uma).
//
// Wellhub (Access Control API): a aluna faz check-in no app → Wellhub chama nosso webhook →
// validamos com POST /access/v1/validate. Endereço e cabeçalhos seguem a documentação pública
// (developers.gympass.com); confirmar com o time de integração ao receber as credenciais.
// TotalPass: a aluna faz check-in no app → TotalPass manda CHECK_IN_CREATED com o endereço de
// confirmação (webhook_confirmations/{token}) → chamamos esse endereço (dev.totalpass.com).

export type Plataforma = "gympass" | "totalpass";

export type ResultadoValidacao = { ok: true } | { ok: false; detalhe: string };

export type Plataformas = {
  configurada(p: Plataforma): boolean;
  validarGympass(gympassId: string): Promise<ResultadoValidacao>;
  confirmarTotalpass(url: string): Promise<ResultadoValidacao>;
};

const env = (k: string) => process.env[k]?.trim() || undefined;

const WELLHUB_URL_PADRAO = "https://api.partners.gympass.com";

// Só confirmamos em endereços HTTPS do próprio TotalPass (o endereço vem no webhook).
export function urlTotalpassConfiavel(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "totalpass.com" || u.hostname.endsWith(".totalpass.com"));
  } catch {
    return false;
  }
}

async function chamar(url: string, init: RequestInit): Promise<ResultadoValidacao> {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
    if (r.ok) return { ok: true };
    const corpo = (await r.text()).slice(0, 200);
    return { ok: false, detalhe: `HTTP ${r.status}${corpo ? `: ${corpo}` : ""}` };
  } catch (e) {
    return { ok: false, detalhe: e instanceof Error && e.name === "TimeoutError" ? "Sem resposta" : "Falha de conexão" };
  }
}

export const plataformasReais: Plataformas = {
  configurada(p) {
    return p === "gympass"
      ? !!(env("WELLHUB_API_KEY") && env("WELLHUB_GYM_ID"))
      : !!env("TOTALPASS_API_KEY");
  },
  validarGympass(gympassId) {
    const base = env("WELLHUB_API_URL") ?? WELLHUB_URL_PADRAO;
    return chamar(`${base}/access/v1/validate`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env("WELLHUB_API_KEY")}`,
        "X-Gym-Id": env("WELLHUB_GYM_ID")!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ gympass_id: gympassId }),
    });
  },
  confirmarTotalpass(url) {
    if (!urlTotalpassConfiavel(url)) return Promise.resolve({ ok: false, detalhe: "Endereço de confirmação inválido" });
    return chamar(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${env("TOTALPASS_API_KEY")}`, "Content-Type": "application/json" },
    });
  },
};

const iguais = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Assinatura do webhook do Wellhub: HMAC-SHA1 do corpo cru com o segredo, em hexadecimal. */
export function assinaturaWellhubValida(corpo: string, assinatura: string | null, segredo: string): boolean {
  if (!assinatura) return false;
  const esperada = createHmac("sha1", segredo).update(corpo).digest("hex");
  return iguais(esperada.toLowerCase(), assinatura.trim().toLowerCase());
}

/** O TotalPass não assina o webhook: o endereço cadastrado leva uma chave secreta (?chave=...). */
export function chaveWebhookValida(recebida: string | null, segredo: string): boolean {
  return !!recebida && iguais(recebida, segredo);
}

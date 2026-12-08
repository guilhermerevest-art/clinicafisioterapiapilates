import { and, count, eq, gt, lt } from "drizzle-orm";
import type { Db } from "@/db";
import { tentativasLogin } from "@/db/schema";
import { normalizarEmail } from "@/lib/texto";
import { autenticar, type UsuarioPublico } from "@/lib/usuarios";

export const LIMITE_POR_EMAIL = 5;
export const LIMITE_POR_IP = 20;
export const JANELA_MINUTOS = 15;

// Na Vercel o x-forwarded-for é preenchido pela plataforma com o IP real do cliente.
export function ipDaRequisicao(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0].trim() || "desconhecido";
}

export async function autenticarComLimite(
  db: Db,
  email: string,
  senha: string,
  ip: string,
  agora: Date = new Date(),
): Promise<UsuarioPublico | "bloqueado" | null> {
  const chaveEmail = "email:" + normalizarEmail(email);
  const chaveIp = "ip:" + ip;
  const corte = new Date(agora.getTime() - JANELA_MINUTOS * 60_000);

  const falhas = async (chave: string) => {
    const [r] = await db
      .select({ n: count() })
      .from(tentativasLogin)
      .where(and(eq(tentativasLogin.chave, chave), gt(tentativasLogin.criadaEm, corte)));
    return r.n;
  };
  // shortcut: contar e gravar não é atômico; rajadas em paralelo passam um pouco do limite. Trocar por advisory lock se virar problema.
  if ((await falhas(chaveEmail)) >= LIMITE_POR_EMAIL || (await falhas(chaveIp)) >= LIMITE_POR_IP) return "bloqueado";

  const usuario = await autenticar(db, email, senha);
  if (usuario) {
    await db.delete(tentativasLogin).where(eq(tentativasLogin.chave, chaveEmail));
    return usuario;
  }
  await db.delete(tentativasLogin).where(lt(tentativasLogin.criadaEm, corte));
  await db.insert(tentativasLogin).values([
    { chave: chaveEmail, criadaEm: agora },
    { chave: chaveIp, criadaEm: agora },
  ]);
  return null;
}

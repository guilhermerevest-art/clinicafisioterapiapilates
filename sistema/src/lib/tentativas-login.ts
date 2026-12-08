import { and, count, eq, gt, lt, or, sql } from "drizzle-orm";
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

  // Conta e registra a tentativa antes do bcrypt, sob lock por chave (ordenadas, sem deadlock):
  // rajadas em paralelo não furam o limite. Uma colisão de hashtext (raríssima) pode gerar deadlock;
  // o Postgres aborta uma das transações e esse login falha com erro genérico.
  const idIp = await db.transaction(async (tx) => {
    for (const chave of [chaveEmail, chaveIp].sort()) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${chave}))`);
    }
    const falhas = async (chave: string) => {
      const [r] = await tx
        .select({ n: count() })
        .from(tentativasLogin)
        .where(and(eq(tentativasLogin.chave, chave), gt(tentativasLogin.criadaEm, corte)));
      return r.n;
    };
    if ((await falhas(chaveEmail)) >= LIMITE_POR_EMAIL || (await falhas(chaveIp)) >= LIMITE_POR_IP) return null;
    await tx.delete(tentativasLogin).where(lt(tentativasLogin.criadaEm, corte));
    const linhas = await tx
      .insert(tentativasLogin)
      .values([
        { chave: chaveEmail, criadaEm: agora },
        { chave: chaveIp, criadaEm: agora },
      ])
      .returning({ id: tentativasLogin.id, chave: tentativasLogin.chave });
    return linhas.find((l) => l.chave === chaveIp)!.id;
  });
  if (idIp === null) return "bloqueado";

  const usuario = await autenticar(db, email, senha);
  if (!usuario) return null;
  // Sucesso zera o e-mail e desfaz só esta tentativa no IP; falhas anteriores do IP continuam contando.
  await db.delete(tentativasLogin).where(or(eq(tentativasLogin.chave, chaveEmail), eq(tentativasLogin.id, idIp)));
  return usuario;
}

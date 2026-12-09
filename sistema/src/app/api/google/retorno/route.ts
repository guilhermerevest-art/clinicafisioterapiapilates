import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { usuarioAtual } from "@/auth";
import { db } from "@/db";
import { logarErro } from "@/lib/erros-db";
import { COOKIE_ESTADO, ESCOPOS, podeUsarGoogle, salvarConta, trocarCodigo } from "@/lib/google-agenda";
import { sincronizarGoogleDepois } from "@/lib/google-depois";

const igual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function GET(req: Request) {
  const url = new URL(req.url);
  const volta = (q: string) => {
    const r = NextResponse.redirect(new URL(`/google-agenda?${q}`, req.url));
    r.cookies.delete({ name: COOKIE_ESTADO, path: "/api/google/retorno" });
    return r;
  };
  const eu = await usuarioAtual();
  if (!eu) return NextResponse.redirect(new URL("/login", req.url));
  if (!podeUsarGoogle(eu.papeis)) return new Response(null, { status: 403 });

  const cookie = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(COOKIE_ESTADO + "="))?.slice(COOKIE_ESTADO.length + 1) ?? "";
  const estado = url.searchParams.get("state") ?? "";
  const codigo = url.searchParams.get("code");
  // Cookie é "<usuário>.<estado>": confere que quem volta é quem começou.
  if (!estado || !igual(cookie, `${eu.id}.${estado}`)) return volta("erro=estado");
  if (url.searchParams.get("error") || !codigo) return volta("erro=negado");

  try {
    const base = process.env.APP_URL || url.origin;
    const r = await trocarCodigo(base, codigo);
    // Na tela de consentimento dá para desmarcar permissões: sem elas a sincronização não funciona.
    const faltando = ESCOPOS.filter((s) => s.includes("calendar") && !r.escopos.includes(s));
    if (faltando.length) return volta("erro=permissoes");
    await salvarConta(db, eu.id, r.refreshToken, r.email);
  } catch (e) {
    logarErro("Google: retorno do OAuth falhou", e);
    return volta("erro=troca");
  }
  sincronizarGoogleDepois();
  return volta("ok=1");
}

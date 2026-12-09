import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { usuarioAtual } from "@/auth";
import { COOKIE_ESTADO, googleConfigurado, podeUsarGoogle, urlAutorizacao } from "@/lib/google-agenda";

// Começa o OAuth: o estado aleatório vai num cookie e volta do Google; o retorno confere os dois.
export async function GET(req: Request) {
  const eu = await usuarioAtual();
  if (!eu) return NextResponse.redirect(new URL("/login", req.url));
  if (!podeUsarGoogle(eu.papeis)) return new Response(null, { status: 403 });
  if (!googleConfigurado()) return NextResponse.redirect(new URL("/google-agenda?erro=config", req.url));
  const base = process.env.APP_URL || new URL(req.url).origin;
  const estado = randomBytes(24).toString("base64url");
  const r = NextResponse.redirect(urlAutorizacao(base, estado));
  r.cookies.set(COOKIE_ESTADO, `${eu.id}.${estado}`, {
    httpOnly: true,
    secure: base.startsWith("https://"),
    sameSite: "lax",
    path: "/api/google/retorno",
    maxAge: 600,
  });
  return r;
}

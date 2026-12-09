import { NextResponse, type NextRequest } from "next/server";

// Portão leve: só checa se há cookie de sessão. Cron e webhooks têm autenticação própria (segredo no header);
// /c/<token> é a confirmação pública do lembrete e /e/<token>, os exercícios para casa; /a/<token>, o aceite de contrato ou termo (o token é a credencial). A checagem real (usuário ativo, papéis) é exigirPermissao.
export function proxy(req: NextRequest) {
  const logado =
    req.cookies.has("authjs.session-token") || req.cookies.has("__Secure-authjs.session-token");
  if (!logado) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!login(?:/|$)|c/|e/|a/|api/auth(?:/|$)|api/cron/|api/webhooks/|_next/|favicon\\.ico$|.*\\.(?:svg|png|jpg|jpeg|webp|ico|css|js|txt|woff2?|webmanifest)$).*)",
  ],
};

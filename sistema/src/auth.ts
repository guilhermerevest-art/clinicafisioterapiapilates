import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { pode, type Acao } from "@/lib/permissoes";
import { autenticarComLimite, ipDaRequisicao } from "@/lib/tentativas-login";
import { usuarioDaSessao, type UsuarioPublico } from "@/lib/usuarios";

class LoginBloqueado extends CredentialsSignin {
  code = "bloqueado";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, senha: {} },
      async authorize(c, req) {
        if (typeof c?.email !== "string" || typeof c?.senha !== "string") return null;
        const r = await autenticarComLimite(db, c.email, c.senha, ipDaRequisicao(req.headers));
        if (r === "bloqueado") throw new LoginBloqueado();
        return r ? { id: r.id } : null;
      },
    }),
  ],
  callbacks: {
    // Sessão guarda só o id; papéis/ativo são relidos do banco a cada checagem.
    jwt: ({ token, user }) => {
      if (user?.id) token.id = user.id;
      return token;
    },
    session: ({ session, token }) => {
      if (typeof token.id === "string") session.user.id = token.id;
      return session;
    },
  },
});

// cache(): várias checagens no mesmo request leem sessão/banco uma vez só.
export const usuarioAtual = cache(async (): Promise<UsuarioPublico | null> => {
  const id = (await auth())?.user?.id;
  return id ? usuarioDaSessao(db, id) : null;
});

export async function exigirPermissao(acao: Acao): Promise<UsuarioPublico> {
  const usuario = await usuarioAtual();
  if (!usuario) redirect("/login");
  if (!pode(usuario.papeis, acao)) forbidden(); // renderiza app/forbidden.tsx (HTTP 403)
  return usuario;
}

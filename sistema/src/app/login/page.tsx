import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthError, CredentialsSignin } from "next-auth";
import { signIn } from "@/auth";
import { Marca } from "@/app/marca";

async function entrar(formData: FormData) {
  "use server";
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      senha: formData.get("senha"),
      redirectTo: "/",
    });
  } catch (e) {
    if (e instanceof AuthError) {
      if (e instanceof CredentialsSignin && e.code === "bloqueado") redirect("/login?erro=3");
      if (e.type === "CredentialsSignin") redirect("/login?erro=1");
      console.error("Falha de autenticação:", e.type);
      redirect("/login?erro=2");
    }
    throw e; // o redirect de sucesso também é uma exceção
  }
}

async function Formulario({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return (
    <form action={entrar} className="cartao mt-10 flex w-full max-w-sm flex-col gap-4 p-6 sm:p-8">
      {erro && (
        <p role="alert" className="aviso-erro">
          {erro === "1"
            ? "E-mail ou senha incorretos."
            : erro === "3"
              ? "Muitas tentativas. Tente de novo em 15 minutos."
              : "Não foi possível entrar. Tente novamente."}
        </p>
      )}
      <label className="campo">
        E-mail
        <input
          name="email"
          type="email"
          required
          autoComplete="username"
          className="entrada"
        />
      </label>
      <label className="campo">
        Senha
        <input
          name="senha"
          type="password"
          required
          autoComplete="current-password"
          className="entrada"
        />
      </label>
      <button type="submit" className="btn-primario w-full">
        Entrar
      </button>
    </form>
  );
}

export default function Login({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-fundo px-4 py-12 sm:px-6 sm:py-16">
      <Marca />
      <Suspense>
        <Formulario searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

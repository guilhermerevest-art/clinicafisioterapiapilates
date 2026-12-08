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
    <form action={entrar} className="mt-10 flex w-full max-w-sm flex-col gap-4">
      {erro && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          {erro === "1"
            ? "E-mail ou senha incorretos."
            : erro === "3"
              ? "Muitas tentativas. Tente de novo em 15 minutos."
              : "Não foi possível entrar. Tente novamente."}
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        E-mail
        <input
          name="email"
          type="email"
          required
          autoComplete="username"
          className="rounded border border-tinta/20 bg-white px-3 py-2 outline-none focus:border-dourado"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Senha
        <input
          name="senha"
          type="password"
          required
          autoComplete="current-password"
          className="rounded border border-tinta/20 bg-white px-3 py-2 outline-none focus:border-dourado"
        />
      </label>
      <button
        type="submit"
        className="rounded bg-dourado px-4 py-2 font-medium text-white hover:bg-dourado-claro"
      >
        Entrar
      </button>
    </form>
  );
}

export default function Login({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <Marca />
      <Suspense>
        <Formulario searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-3 px-4 py-16 text-center">
      <h1 className="titulo">Acesso negado</h1>
      <p className="texto-suave">Você não tem permissão para acessar esta página.</p>
      <Link href="/" className="link">
        Voltar ao início
      </Link>
    </main>
  );
}

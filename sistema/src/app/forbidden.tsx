import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-16 text-center">
      <h1 className="font-marca text-3xl">Acesso negado</h1>
      <p>Você não tem permissão para acessar esta página.</p>
      <Link href="/" className="text-dourado underline">
        Voltar ao início
      </Link>
    </main>
  );
}

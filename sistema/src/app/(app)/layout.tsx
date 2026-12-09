import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { exigirPermissao, signOut } from "@/auth";
import { pode } from "@/lib/permissoes";

async function sair() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

async function Shell({ children }: { children: React.ReactNode }) {
  const usuario = await exigirPermissao("clientes:ver");
  const link = "rounded px-3 py-2 hover:bg-white/10";
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="flex flex-col gap-3 bg-escuro p-4 text-fundo md:w-56 md:gap-6 print:hidden">
        <div className="flex items-center gap-3">
          <Image src="/logo-rtb-monograma.png" alt="" width={45} height={32} className="h-8 w-auto" />
          <div>
            <p className="font-marca text-xl leading-tight">Rute Barcelos</p>
            <p className="text-xs text-fundo/70">{usuario.nome}</p>
          </div>
        </div>
        <nav className="flex flex-wrap gap-1 text-sm md:flex-col">
          <Link href="/" className={link}>Início</Link>
          <Link href="/clientes" className={link}>Clientes</Link>
          {pode(usuario.papeis, "turmas:ver") && <Link href="/turmas" className={link}>Pilates</Link>}
          {pode(usuario.papeis, "agenda:ver") && <Link href="/agenda" className={link}>Agenda</Link>}
          {pode(usuario.papeis, "usuarios:gerenciar") && <Link href="/usuarios" className={link}>Usuários</Link>}
          <form action={sair}>
            <button type="submit" className={`${link} w-full text-left`}>Sair</button>
          </form>
        </nav>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

import { redirect } from "next/navigation";
import { Suspense } from "react";
import { exigirPermissao, usuarioAtual } from "@/auth";
import { pode } from "@/lib/permissoes";
import { Menu } from "./menu";

async function Shell({ children }: { children: React.ReactNode }) {
  // Login do tablet da recepção vai direto para a tela de check-in.
  const atual = await usuarioAtual();
  if (atual && !pode(atual.papeis, "clientes:ver") && pode(atual.papeis, "checkin:fazer")) redirect("/checkin");
  const usuario = await exigirPermissao("clientes:ver");
  const itens = [
    { href: "/", rotulo: "Início", icone: "inicio" as const },
    { href: "/clientes", rotulo: "Clientes", icone: "clientes" as const },
    ...(pode(usuario.papeis, "turmas:ver") ? [{ href: "/turmas", rotulo: "Pilates", icone: "pilates" as const }] : []),
    ...(pode(usuario.papeis, "agenda:ver") ? [{ href: "/agenda", rotulo: "Agenda", icone: "agenda" as const }] : []),
    ...(pode(usuario.papeis, "financeiro:ver") ? [{ href: "/financeiro", rotulo: "Financeiro", icone: "financeiro" as const }] : []),
    ...(pode(usuario.papeis, "turmas:ver") || pode(usuario.papeis, "agenda:ver")
      ? [{ href: "/relatorios", rotulo: "Relatórios", icone: "relatorios" as const }]
      : []),
    ...(pode(usuario.papeis, "usuarios:gerenciar")
      ? [{ href: "/usuarios", rotulo: "Usuários", icone: "usuarios" as const }]
      : []),
  ];
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <Menu itens={itens} nome={usuario.nome} />
      {/* pb deixa folga para a barra inferior fixa do celular (min-h-14 + área segura). */}
      <main className="min-w-0 flex-1 px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:p-8 lg:p-10 print:p-6">
        <div className="mx-auto w-full max-w-5xl">{children}</div>
      </main>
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

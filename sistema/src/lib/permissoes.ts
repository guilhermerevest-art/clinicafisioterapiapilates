export type Papel = "admin" | "fisioterapeuta" | "professora" | "recepcao";
export type Acao =
  | "usuarios:gerenciar"
  | "clientes:ver"
  | "clientes:editar"
  | "prontuario:ver"
  | "prontuario:todos"
  | "financeiro:ver"
  | "turmas:ver"
  | "turmas:gerenciar"
  | "agenda:ver"
  | "agenda:todas"
  | "pacotes:gerenciar"
  | "whatsapp:gerenciar"
  | "checkin:fazer"
  | "interessados:gerenciar";

const MATRIZ: Record<Papel, "todas" | Acao[]> = {
  admin: "todas",
  fisioterapeuta: ["clientes:ver", "clientes:editar", "prontuario:ver", "agenda:ver", "interessados:gerenciar"],
  professora: ["clientes:ver", "turmas:ver", "checkin:fazer", "interessados:gerenciar"],
  // Login do tablet da recepção: só abre a tela de check-in.
  recepcao: ["checkin:fazer"],
};

export function pode(papeis: Papel[], acao: Acao): boolean {
  return papeis.some((p) => {
    const a = MATRIZ[p];
    return a === "todas" || a?.includes(acao);
  });
}

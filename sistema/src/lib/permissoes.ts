export type Papel = "admin" | "fisioterapeuta" | "professora";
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
  | "whatsapp:gerenciar";

const MATRIZ: Record<Papel, "todas" | Acao[]> = {
  admin: "todas",
  fisioterapeuta: ["clientes:ver", "clientes:editar", "prontuario:ver", "agenda:ver"],
  professora: ["clientes:ver", "turmas:ver"],
};

export function pode(papeis: Papel[], acao: Acao): boolean {
  return papeis.some((p) => {
    const a = MATRIZ[p];
    return a === "todas" || a?.includes(acao);
  });
}

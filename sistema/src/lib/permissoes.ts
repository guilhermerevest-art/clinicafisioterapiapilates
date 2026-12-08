export type Papel = "admin" | "fisioterapeuta" | "professora";
export type Acao =
  | "usuarios:gerenciar"
  | "clientes:ver"
  | "clientes:editar"
  | "prontuario:ver"
  | "financeiro:ver"
  | "turmas:ver"
  | "turmas:gerenciar";

const MATRIZ: Record<Papel, "todas" | Acao[]> = {
  admin: "todas",
  fisioterapeuta: ["clientes:ver", "clientes:editar", "prontuario:ver"],
  professora: ["clientes:ver", "turmas:ver"],
};

export function pode(papeis: Papel[], acao: Acao): boolean {
  return papeis.some((p) => {
    const a = MATRIZ[p];
    return a === "todas" || a?.includes(acao);
  });
}

import { expect, test } from "vitest";
import { pode } from "@/lib/permissoes";

test("professora não vê prontuário nem financeiro", () => {
  expect(pode(["professora"], "prontuario:ver")).toBe(false);
  expect(pode(["professora"], "financeiro:ver")).toBe(false);
  expect(pode(["professora"], "turmas:ver")).toBe(true);
});
test("fisioterapeuta vê prontuário, não gerencia usuários", () => {
  expect(pode(["fisioterapeuta"], "prontuario:ver")).toBe(true);
  expect(pode(["fisioterapeuta"], "usuarios:gerenciar")).toBe(false);
});
test("papéis somam", () => {
  expect(pode(["professora", "fisioterapeuta"], "prontuario:ver")).toBe(true);
});
test("admin pode tudo", () => expect(pode(["admin"], "financeiro:ver")).toBe(true));

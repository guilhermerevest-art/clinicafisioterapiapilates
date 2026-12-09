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
test("negativos e admin gerencia usuários", () => {
  expect(pode(["professora"], "clientes:editar")).toBe(false);
  expect(pode(["fisioterapeuta"], "financeiro:ver")).toBe(false);
  expect(pode(["fisioterapeuta"], "turmas:gerenciar")).toBe(false);
  expect(pode(["admin"], "usuarios:gerenciar")).toBe(true);
});
test("admin pode tudo", () => expect(pode(["admin"], "financeiro:ver")).toBe(true));
test("agenda e pacotes", () => {
  for (const a of ["agenda:ver", "agenda:todas", "pacotes:gerenciar"] as const) {
    expect(pode(["admin"], a)).toBe(true);
    expect(pode(["professora"], a)).toBe(false);
  }
  expect(pode(["fisioterapeuta"], "agenda:ver")).toBe(true);
  expect(pode(["fisioterapeuta"], "agenda:todas")).toBe(false);
  expect(pode(["fisioterapeuta"], "pacotes:gerenciar")).toBe(false);
});
test("WhatsApp é só da admin", () => {
  expect(pode(["admin"], "whatsapp:gerenciar")).toBe(true);
  expect(pode(["fisioterapeuta"], "whatsapp:gerenciar")).toBe(false);
  expect(pode(["professora"], "whatsapp:gerenciar")).toBe(false);
});

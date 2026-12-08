import { expect, test, vi } from "vitest";
import { logarErro, violacaoUnica } from "@/lib/erros-db";

test("violacaoUnica reconhece 23505 direto e aninhado em cause", () => {
  expect(violacaoUnica({ code: "23505" })).toBe(true);
  expect(violacaoUnica({ message: "x", cause: { code: "23505" } })).toBe(true);
  expect(violacaoUnica({ code: "23502" })).toBe(false);
  expect(violacaoUnica(null)).toBe(false);
});

test("logarErro não vaza mensagem nem parâmetros", () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const e = Object.assign(new Error("insert ... params: 123.456.789-09, segredohash"), {
    cause: { code: "23505" },
  });
  logarErro("Erro X", e);
  const saida = JSON.stringify(spy.mock.calls);
  expect(saida).toContain("23505");
  expect(saida).not.toContain("123.456");
  expect(saida).not.toContain("segredohash");
  spy.mockRestore();
});

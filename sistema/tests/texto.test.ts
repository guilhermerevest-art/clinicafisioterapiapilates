import { expect, test } from "vitest";
import { cpfValido, normalizarTelefone, semAcento } from "@/lib/texto";

test.each([
  ["(34) 98423-5356", "5534984235356"],
  ["34984235356", "5534984235356"],
  ["+55 34 98423-5356", "5534984235356"],
  ["(34) 3333-4444", "553433334444"],
])("normalizarTelefone(%s)", (e, s) => expect(normalizarTelefone(e)).toBe(s));
test("telefone curto é inválido", () => expect(() => normalizarTelefone("98423")).toThrow("Telefone inválido"));
test("semAcento", () => expect(semAcento(" Conceição ")).toBe("conceicao"));
test("cpf", () => {
  expect(cpfValido("529.982.247-25")).toBe(true);
  expect(cpfValido("111.111.111-11")).toBe(false);
  expect(cpfValido("529.982.247-24")).toBe(false);
});

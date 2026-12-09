import { expect, test } from "vitest";
import { centavos, reais } from "@/lib/dinheiro";

test("centavos aceita formatos brasileiros", () => {
  expect(centavos("1.200,50")).toBe(120050);
  expect(centavos("R$ 80")).toBe(8000);
  expect(centavos("80,5")).toBe(8050);
  expect(centavos("0")).toBe(0);
});

test("centavos recusa vazio, letras, negativo e mais de 2 casas", () => {
  for (const t of ["", "abc", "-5", "1,234"]) expect(centavos(t)).toBeNull();
});

test("reais formata em BRL", () => {
  expect(reais(120050)).toBe("R$ 1.200,50");
});

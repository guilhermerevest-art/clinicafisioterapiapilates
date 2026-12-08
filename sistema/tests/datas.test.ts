import { expect, test } from "vitest";
import { dataBR, dataPorExtenso, dataReal, diaDaSemana, segundaDaSemana, somarDias } from "@/lib/datas";

test("dia da semana", () => {
  expect(diaDaSemana("2026-12-07")).toBe(1); // segunda
  expect(diaDaSemana("2026-12-13")).toBe(7); // domingo
});
test("somar dias atravessa mês e ano", () => {
  expect(somarDias("2026-12-30", 3)).toBe("2027-01-02");
  expect(somarDias("2026-03-01", -1)).toBe("2026-02-28");
});
test("segunda da semana", () => {
  expect(segundaDaSemana("2026-12-10")).toBe("2026-12-07");
  expect(segundaDaSemana("2026-12-13")).toBe("2026-12-07");
  expect(segundaDaSemana("2026-12-07")).toBe("2026-12-07");
});
test("dataReal", () => {
  expect(dataReal("2026-02-29")).toBe(false);
  expect(dataReal("2028-02-29")).toBe(true);
  expect(dataReal("2026-1-01")).toBe(false);
});
test("datas por extenso", () => {
  expect(dataPorExtenso("2026-12-09")).toBe("quarta, 09/12");
  expect(dataPorExtenso("2026-12-13")).toBe("domingo, 13/12");
  expect(dataBR("2026-12-09")).toBe("09/12/2026");
});

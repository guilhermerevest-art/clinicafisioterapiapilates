import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { criarAtendimento } from "@/lib/atendimentos";
import { criarCliente } from "@/lib/clientes";
import {
  adicionarAdendoAvaliacao,
  adicionarFrase,
  campoMedida,
  criarTeste,
  definirPrazoDoCliente,
  definirPrazoReavaliacaoPadrao,
  editarTeste,
  evolucaoDoCliente,
  listarFrases,
  listarTestes,
  podeVerEvolucao,
  prazoReavaliacaoPadrao,
  reavaliacoesPendentes,
  registrarAvaliacao,
  removerFrase,
  seriesDaEvolucao,
  somarMeses,
} from "@/lib/evolucao";
import { matricular } from "@/lib/matriculas";
import { criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
type U = { id: string; papeis: ("admin" | "fisioterapeuta" | "professora" | "recepcao")[] };
let admin: U, prof: U, prof2: U, fisio: U, profSemCrefito: U;

const usuario = async (nome: string, papeis: U["papeis"], crefito?: string): Promise<U> => {
  const u = await criarUsuario(db, { nome, email: `${nome}@x.com`, senha: "12345678", crefito, papeis });
  return { id: u.id, papeis };
};

beforeEach(async () => {
  db = await criarDbTeste();
  admin = await usuario("adm", ["admin", "fisioterapeuta", "professora"], "1-F");
  prof = await usuario("paula", ["professora"], "2-F");
  prof2 = await usuario("lia", ["professora"], "3-F");
  fisio = await usuario("rute", ["fisioterapeuta"], "4-F");
  profSemCrefito = await usuario("sem", ["professora"]);
}, 60000);

const cliente = (nome: string) => criarCliente(db, { nome, telefone: "34999990000", aceitaWhatsapp: true, consentimento: true });
async function aluna(nome: string, professora: U) {
  const c = await cliente(nome);
  const t = await criarTurma(db, { nome: `T ${nome}`, professoraId: professora.id, capacidade: 4 });
  await matricular(db, { clienteId: c.id, turmaId: t.id, inicio: "2026-01-01", formaPagamento: "mensalidade" });
  return c;
}

test("somarMeses ajusta o fim do mês", () => {
  expect(somarMeses("2026-01-31", 1)).toBe("2026-02-28");
  expect(somarMeses("2026-11-15", 3)).toBe("2027-02-15");
  expect(somarMeses("2028-02-29", 12)).toBe("2029-02-28");
});

test("catálogo vem com testes sugeridos; criar, editar e desativar", async () => {
  const iniciais = await listarTestes(db);
  expect(iniciais.map((t) => t.nome)).toContain("Dor (escala de 0 a 10)");
  const t = await criarTeste(db, { nome: "Flexão de quadril", unidade: "graus", tipo: "numero", temLado: true, ordem: 7 });
  await editarTeste(db, t.id, { nome: "Flexão de quadril (ADM)", unidade: "graus", temLado: true, ordem: 7, ativo: false });
  expect((await listarTestes(db, { soAtivos: true })).some((x) => x.id === t.id)).toBe(false);
  expect((await listarTestes(db)).find((x) => x.id === t.id)?.nome).toBe("Flexão de quadril (ADM)");
  await expect(criarTeste(db, { nome: "", tipo: "numero" })).rejects.toThrow("Informe o nome do teste");
  await expect(criarTeste(db, { nome: "X", tipo: "foto" })).rejects.toThrow("Tipo inválido");
});

test("acesso: admin todos, professora só as alunas, fisio só os pacientes", async () => {
  const a = await aluna("Ana", prof);
  expect(await podeVerEvolucao(db, admin, a.id)).toBe(true);
  expect(await podeVerEvolucao(db, prof, a.id)).toBe(true);
  expect(await podeVerEvolucao(db, prof2, a.id)).toBe(false);
  expect(await podeVerEvolucao(db, fisio, a.id)).toBe(false);
  await criarAtendimento(db, { clienteId: a.id, profissionalId: fisio.id, data: "2026-11-10", inicio: "10:00", duracaoMin: 60, tipo: "consulta" });
  expect(await podeVerEvolucao(db, fisio, a.id)).toBe(true);
  expect(await podeVerEvolucao(db, { id: prof.id, papeis: ["recepcao"] }, a.id)).toBe(false);
});

test("registrar avaliação: assina, valida números, calcula reavaliação e não aceita sem CREFITO", async () => {
  const a = await aluna("Ana", prof);
  const [dor, , , equilibrio, , postural] = await listarTestes(db);
  const av = await registrarAvaliacao(
    db,
    prof,
    a.id,
    {
      data: "2026-11-10",
      nivel: "iniciante",
      objetivos: "Fortalecer core",
      medidas: {
        [campoMedida(dor.id)]: "6",
        [campoMedida(equilibrio.id, "direito")]: "12,5",
        [campoMedida(equilibrio.id, "esquerdo")]: "",
        [campoMedida(postural.id)]: "Ombros anteriorizados",
      },
    },
    "2026-12-09",
  );
  expect([av.profissionalNome, av.profissionalCrefito, av.proximaReavaliacao]).toEqual(["paula", "2-F", "2027-02-10"]);
  const [comp] = await evolucaoDoCliente(db, a.id);
  expect(comp.medidas.map((m) => [m.nome, m.lado, m.valorNumero, m.valorTexto])).toEqual([
    ["Dor (escala de 0 a 10)", null, 6, null],
    ["Equilíbrio em um pé", "direito", 12.5, null],
    ["Observação postural", null, null, "Ombros anteriorizados"],
  ]);
  await expect(registrarAvaliacao(db, prof, a.id, { data: "2026-11-10", medidas: { [campoMedida(dor.id)]: "seis" } }, "2026-12-09")).rejects.toThrow(
    "Dor (escala de 0 a 10): valor inválido",
  );
  await expect(registrarAvaliacao(db, prof, a.id, { data: "2026-11-10" }, "2026-12-09")).rejects.toThrow("Preencha ao menos");
  await expect(registrarAvaliacao(db, prof, a.id, { data: "2026-12-10", objetivos: "x" }, "2026-12-09")).rejects.toThrow("A data não pode ser futura");
  await expect(registrarAvaliacao(db, prof2, a.id, { data: "2026-11-10", objetivos: "x" }, "2026-12-09")).rejects.toThrow("Cliente não encontrado");
  const b = await aluna("Bia", profSemCrefito);
  await expect(registrarAvaliacao(db, profSemCrefito, b.id, { data: "2026-11-10", objetivos: "x" }, "2026-12-09")).rejects.toThrow("Cadastre o CREFITO");
});

test("prazo da reavaliação: padrão configurável e prazo por aluno", async () => {
  const a = await aluna("Ana", prof);
  expect(await prazoReavaliacaoPadrao(db)).toBe(3);
  await definirPrazoReavaliacaoPadrao(db, "6");
  let av = await registrarAvaliacao(db, prof, a.id, { data: "2026-06-01", objetivos: "x" }, "2026-12-09");
  expect(av.proximaReavaliacao).toBe("2026-12-01");
  await definirPrazoDoCliente(db, a.id, "2");
  av = await registrarAvaliacao(db, prof, a.id, { data: "2026-12-01", objetivos: "x" }, "2026-12-09");
  expect(av.proximaReavaliacao).toBe("2027-02-01");
  await definirPrazoDoCliente(db, a.id, "");
  await expect(definirPrazoReavaliacaoPadrao(db, "0")).rejects.toThrow("Prazo inválido");
});

test("reavaliação pendente usa só a última avaliação e respeita o acesso", async () => {
  const a = await aluna("Ana", prof);
  const b = await aluna("Bia", prof2);
  await registrarAvaliacao(db, prof, a.id, { data: "2026-08-01", objetivos: "x" }, "2026-12-09"); // vence 01/11
  await registrarAvaliacao(db, prof2, b.id, { data: "2026-09-12", objetivos: "x" }, "2026-12-09"); // vence 12/12
  expect((await reavaliacoesPendentes(db, admin, "2026-12-09")).map((r) => [r.nome, r.proxima])).toEqual([
    ["Ana", "2026-11-01"],
    ["Bia", "2026-12-12"],
  ]);
  expect((await reavaliacoesPendentes(db, prof, "2026-12-09")).map((r) => r.nome)).toEqual(["Ana"]);
  await registrarAvaliacao(db, prof, a.id, { data: "2026-12-05", objetivos: "y" }, "2026-12-09");
  expect((await reavaliacoesPendentes(db, prof, "2026-12-09")).map((r) => r.nome)).toEqual([]);
});

test("séries do gráfico e adendo", async () => {
  const a = await aluna("Ana", prof);
  const [dor] = await listarTestes(db);
  const av1 = await registrarAvaliacao(db, prof, a.id, { data: "2026-06-01", medidas: { [campoMedida(dor.id)]: "7" } }, "2026-12-09");
  await registrarAvaliacao(db, prof, a.id, { data: "2026-09-01", medidas: { [campoMedida(dor.id)]: "4" } }, "2026-12-09");
  const s = seriesDaEvolucao(await evolucaoDoCliente(db, a.id));
  expect(s).toEqual([{ chave: `${dor.id}:-`, nome: "Dor (escala de 0 a 10)", unidade: "pontos", pontos: [{ data: "2026-06-01", valor: 7 }, { data: "2026-09-01", valor: 4 }] }]);
  await adicionarAdendoAvaliacao(db, prof, av1.id, "Valor medido após aquecimento");
  await expect(adicionarAdendoAvaliacao(db, prof2, av1.id, "x")).rejects.toThrow("Avaliação não encontrada");
  const comp = await evolucaoDoCliente(db, a.id);
  expect(comp[1].adendos.map((x) => [x.texto, x.profissionalCrefito])).toEqual([["Valor medido após aquecimento", "2-F"]]);
});

test("frases prontas são de cada usuário", async () => {
  await adicionarFrase(db, fisio.id, "Paciente relata melhora da dor.");
  await adicionarFrase(db, prof.id, "Outra");
  const fs = await listarFrases(db, fisio.id);
  expect(fs.map((f) => f.texto)).toEqual(["Paciente relata melhora da dor."]);
  await removerFrase(db, prof.id, fs[0].id);
  expect(await listarFrases(db, fisio.id)).toHaveLength(1);
  await removerFrase(db, fisio.id, fs[0].id);
  expect(await listarFrases(db, fisio.id)).toHaveLength(0);
});

test("avaliação do cliente guarda tipo e exame físico; peso, IMC e dor viram gráfico", async () => {
  const c = await aluna("Exa", prof);
  await registrarAvaliacao(db, prof, c.id, { data: "2026-09-01", tipo: "fisio", exame: { peso: "70,5", altura: "165", eva: "6", posturaAnterior: "Ombro D elevado", lixo: "x", fc: "" } }, "2026-12-09");
  await registrarAvaliacao(db, prof, c.id, { data: "2026-12-01", exame: { peso: "68", altura: "165", eva: "2" } }, "2026-12-09");
  const avs = await evolucaoDoCliente(db, c.id);
  expect(avs[1].tipo).toBe("fisio");
  expect(avs[1].exame).toEqual({ peso: 70.5, altura: 165, eva: 6, posturaAnterior: "Ombro D elevado" });
  expect(avs[0].tipo).toBe("pilates");
  const series = seriesDaEvolucao(avs);
  expect(series.slice(0, 3).map((s) => [s.nome, s.pontos.map((p) => p.valor)])).toEqual([
    ["Peso", [70.5, 68]],
    ["IMC", [25.9, 25]],
    ["Dor (EVA)", [6, 2]],
  ]);
  await expect(registrarAvaliacao(db, prof, c.id, { data: "2026-12-02", exame: { spo2: "120" } }, "2026-12-09")).rejects.toThrow("Saturação: valor inválido");
  await expect(registrarAvaliacao(db, prof, c.id, { data: "2026-12-02", tipo: "outro", objetivos: "x" }, "2026-12-09")).rejects.toThrow("Tipo de avaliação inválido");
});

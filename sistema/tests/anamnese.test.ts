import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { buscarAnamnese, podeVerAnamnese, salvarAnamnese, validarAnamnese, versoesDaAnamnese } from "@/lib/anamnese";
import { alertasDaAnamnese } from "@/lib/anamnese-campos";
import { criarCliente, definirClienteAtivo } from "@/lib/clientes";
import { anonimizarCliente, dadosDoCliente } from "@/lib/lgpd";
import { matricular } from "@/lib/matriculas";
import { criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import { criarDbTeste } from "./helpers/db";

let db: Db;
type U = { id: string; papeis: ("admin" | "fisioterapeuta" | "professora" | "recepcao")[] };
let admin: U, prof: U, prof2: U, fisio: U, recepcao: U;

const usuario = async (nome: string, papeis: U["papeis"], crefito?: string): Promise<U> => {
  const u = await criarUsuario(db, { nome, email: `${nome}@x.com`, senha: "12345678", crefito, papeis });
  return { id: u.id, papeis };
};
const cliente = (nome: string) => criarCliente(db, { nome, telefone: "34999990000", aceitaWhatsapp: true, consentimento: true });

beforeEach(async () => {
  db = await criarDbTeste();
  admin = await usuario("adm", ["admin"], "1-F");
  prof = await usuario("paula", ["professora"]);
  prof2 = await usuario("lia", ["professora"]);
  fisio = await usuario("rute", ["fisioterapeuta"], "4-F");
  recepcao = await usuario("tablet", ["recepcao"]);
}, 60000);

test("validarAnamnese guarda só campos conhecidos e preenchidos, com dor numérica e condições na ordem da lista", () => {
  const d = validarAnamnese({ queixaPrincipal: "  Dor lombar ", dorIntensidade: "7", condicoes: ["Hérnia de disco", "Hipertensão"], outra: "x", alergias: "" });
  expect(d).toEqual({ queixaPrincipal: "Dor lombar", dorIntensidade: 7, condicoes: ["Hipertensão", "Hérnia de disco"] });
  expect(() => validarAnamnese({ dorIntensidade: "11" })).toThrow("Dor: use um número de 0 a 10");
  expect(() => validarAnamnese({ sono: "Ótimo" })).toThrow("Sono: opção inválida");
  expect(() => validarAnamnese({ condicoes: ["Gripe"] })).toThrow("Condição de saúde inválida");
  expect(() => validarAnamnese({ queixaPrincipal: "   " })).toThrow("Preencha ao menos um campo da anamnese");
  expect(() => validarAnamnese({ observacoes: "a".repeat(3001) })).toThrow("Observações: texto muito longo");
});

test("alertas juntam condições, gestação, dor forte, liberação pendente e restrições", () => {
  expect(
    alertasDaAnamnese({ condicoes: ["Hipertensão"], gestante: "Sim", gestacaoDetalhe: "20 semanas", dorIntensidade: 8, liberacaoMedica: "Pendente", restricoes: "Evitar flexão" }),
  ).toEqual(["Hipertensão", "Gestante (20 semanas)", "Dor forte (EVA 8)", "Liberação médica pendente", "Evitar flexão"]);
  expect(alertasDaAnamnese({ dorIntensidade: 3 })).toEqual([]);
});

test("cada salvamento vira uma versão nova, com autor; a atual é a mais recente", async () => {
  const c = await cliente("Ana");
  await salvarAnamnese(db, fisio, c.id, { queixaPrincipal: "Dor no ombro" });
  await new Promise((r) => setTimeout(r, 5));
  await salvarAnamnese(db, admin, c.id, { queixaPrincipal: "Dor no ombro, melhorando", sono: "Bom" });
  const vs = await versoesDaAnamnese(db, c.id);
  expect(vs.map((v) => v.autorNome)).toEqual(["adm", "rute"]);
  const atual = await buscarAnamnese(db, c.id);
  expect(atual?.dados).toEqual({ queixaPrincipal: "Dor no ombro, melhorando", sono: "Bom" });
  expect(atual?.autorCrefito).toBe("1-F");
  const antiga = await buscarAnamnese(db, c.id, vs[1].id);
  expect(antiga?.dados.queixaPrincipal).toBe("Dor no ombro");
  // Versão de outro cliente não aparece.
  const outro = await cliente("Bia");
  expect(await buscarAnamnese(db, outro.id, vs[1].id)).toBeNull();
});

test("acesso: quem edita clientes vê todos; professora só as alunas dela; recepção nenhum", async () => {
  const c = await cliente("Carla");
  const t = await criarTurma(db, { nome: "T1", professoraId: prof.id, capacidade: 4 });
  await matricular(db, { clienteId: c.id, turmaId: t.id, inicio: "2026-01-01", formaPagamento: "mensalidade" });
  expect(await podeVerAnamnese(db, admin, c.id)).toBe(true);
  expect(await podeVerAnamnese(db, fisio, c.id)).toBe(true);
  expect(await podeVerAnamnese(db, prof, c.id)).toBe(true);
  expect(await podeVerAnamnese(db, prof2, c.id)).toBe(false);
  expect(await podeVerAnamnese(db, recepcao, c.id)).toBe(false);
  await salvarAnamnese(db, prof, c.id, { restricoes: "Evitar impacto" });
  await expect(salvarAnamnese(db, prof2, c.id, { restricoes: "x" })).rejects.toThrow("Cliente não encontrado");
});

test("LGPD: a cópia dos dados leva a anamnese e a anonimização apaga todas as versões", async () => {
  const c = await cliente("Dora");
  await salvarAnamnese(db, fisio, c.id, { queixaPrincipal: "Tontura", condicoes: ["Labirintite ou tontura"] });
  const dados = await dadosDoCliente(db, c.id, { comSaude: true });
  expect((dados?.saude as { anamnese: { dados: unknown }[] }).anamnese[0].dados).toEqual({ queixaPrincipal: "Tontura", condicoes: ["Labirintite ou tontura"] });
  await definirClienteAtivo(db, c.id, false);
  await anonimizarCliente(db, c.id, admin.id);
  expect(await versoesDaAnamnese(db, c.id)).toEqual([]);
  await expect(salvarAnamnese(db, fisio, c.id, { queixaPrincipal: "x" })).rejects.toThrow("Cliente anonimizado: cadastro travado");
});


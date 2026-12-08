import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import type { Db } from "@/db";
import { aulas, reposicoes } from "@/db/schema";
import { encerrarMatricula, matricular } from "@/lib/matriculas";
import { adicionarHorario, criarTurma } from "@/lib/turmas";
import { criarUsuario } from "@/lib/usuarios";
import {
  buscarCliente,
  buscarClientes,
  clienteDaProfessora,
  criarCliente,
  definirClienteAtivo,
  definirFoto,
  editarCliente,
  FOTO_MAX_BYTES,
  fotoDoCliente,
  podeVerCliente,
  removerFoto,
} from "@/lib/clientes";
import { criarDbTeste } from "./helpers/db";

let db: Db;
beforeEach(async () => {
  db = await criarDbTeste();
});

const base = { nome: "Maria Conceição", telefone: "(34) 98423-5356", aceitaWhatsapp: true, consentimento: true };

test("cria com consentimento e versão do termo", async () => {
  const c = await criarCliente(db, base);
  expect(c.telefone).toBe("5534984235356");
  expect(c.consentimentoVersao).toBe("2026-12");
  expect(c.consentimentoEm).toBeInstanceOf(Date);
});
test("sem consentimento não cria", async () => {
  await expect(criarCliente(db, { ...base, consentimento: false })).rejects.toThrow("É preciso o consentimento do cliente");
});
test("busca sem acento e por parte do nome", async () => {
  await criarCliente(db, base);
  await criarCliente(db, { ...base, nome: "Ana Paula" });
  await criarCliente(db, { ...base, nome: "Mariana" });
  expect((await buscarClientes(db, { busca: "conceicao" })).map((c) => c.nome)).toEqual(["Maria Conceição"]);
  expect((await buscarClientes(db, { busca: "ana" })).map((c) => c.nome)).toEqual(["Ana Paula", "Mariana"]);
});
test("busca por telefone", async () => {
  await criarCliente(db, base);
  expect((await buscarClientes(db, { busca: "98423" })).length).toBeGreaterThan(0);
});
test("busca com menos de 3 dígitos não casa telefone", async () => {
  await criarCliente(db, base);
  expect(await buscarClientes(db, { busca: "55" })).toHaveLength(0);
});
test("% e _ na busca são literais", async () => {
  await criarCliente(db, base);
  expect(await buscarClientes(db, { busca: "%" })).toHaveLength(0);
  expect(await buscarClientes(db, { busca: "_" })).toHaveLength(0);
});
test("inativo some da busca padrão", async () => {
  const c = await criarCliente(db, { ...base, nome: "Zuleica" });
  await definirClienteAtivo(db, c.id, false);
  expect(await buscarClientes(db, { busca: "zuleica" })).toHaveLength(0);
  expect(await buscarClientes(db, { busca: "zuleica", incluirInativos: true })).toHaveLength(1);
});
test("CPF duplicado", async () => {
  await criarCliente(db, { ...base, nome: "Aa", cpf: "529.982.247-25" });
  await expect(criarCliente(db, { ...base, nome: "Bb", cpf: "52998224725" })).rejects.toThrow("CPF já cadastrado");
});
test("CPF inválido e nascimento futuro", async () => {
  await expect(criarCliente(db, { ...base, cpf: "111.111.111-11" })).rejects.toThrow("CPF inválido");
  await expect(criarCliente(db, { ...base, nascimento: "2999-01-01" })).rejects.toThrow("Data de nascimento inválida");
});
test("data impossível e campos vazios têm mensagem própria", async () => {
  await expect(criarCliente(db, { ...base, nascimento: "2023-02-30" })).rejects.toThrow("Data de nascimento inválida");
  await expect(criarCliente(db, { ...base, nome: "" })).rejects.toThrow("Informe o nome");
  await expect(criarCliente(db, { ...base, telefone: "" })).rejects.toThrow("Telefone inválido");
});
test("edita sem mexer no consentimento e permite manter o próprio CPF", async () => {
  const c = await criarCliente(db, { ...base, cpf: "529.982.247-25" });
  const e = await editarCliente(db, c.id, { ...base, consentimento: undefined, nome: "Maria Silva", cpf: "52998224725", nascimento: "1980-05-10" });
  expect(e.nomeBusca).toBe("maria silva");
  expect(e.nascimento).toBe("1980-05-10");
  expect(e.consentimentoEm).toEqual(c.consentimentoEm);
});

describe("professora vê só suas alunas", () => {
  const cli = (nome: string) => criarCliente(db, { ...base, nome });
  async function cenario() {
    const mk = (n: string) => criarUsuario(db, { nome: n, email: n + "@x.com", senha: "12345678", papeis: ["professora"] });
    const [prof, outra] = [await mk("prof"), await mk("outra")];
    const t1 = await criarTurma(db, { nome: "T1", professoraId: prof.id, capacidade: 5 });
    const t2 = await criarTurma(db, { nome: "T2", professoraId: outra.id, capacidade: 5 });
    return { prof, t1, t2, a1: await cli("Aluna Um"), a2: await cli("Aluna Dois") };
  }
  const mat = (clienteId: string, turmaId: string) =>
    matricular(db, { clienteId, turmaId, inicio: "2020-01-06", formaPagamento: "mensalidade" });

  test("só encontra alunas das suas turmas", async () => {
    const { prof, t1, t2, a1, a2 } = await cenario();
    await cli("Aluna Sem Turma");
    await mat(a1.id, t1.id);
    await mat(a2.id, t2.id);
    expect((await buscarClientes(db, { professoraId: prof.id })).map((c) => c.id)).toEqual([a1.id]);
    expect(await clienteDaProfessora(db, a1.id, prof.id)).toBe(true);
    expect(await clienteDaProfessora(db, a2.id, prof.id)).toBe(false);
  });
  test("podeVerCliente: admin e fisio veem qualquer cliente; professora só as dela; sem papel, nenhuma", async () => {
    const { prof, t1, t2, a1, a2 } = await cenario();
    await mat(a1.id, t1.id);
    await mat(a2.id, t2.id);
    expect(await podeVerCliente(db, { id: prof.id, papeis: ["admin"] }, a2.id)).toBe(true);
    expect(await podeVerCliente(db, { id: prof.id, papeis: ["fisioterapeuta"] }, a2.id)).toBe(true);
    expect(await podeVerCliente(db, { id: prof.id, papeis: ["professora"] }, a1.id)).toBe(true);
    expect(await podeVerCliente(db, { id: prof.id, papeis: ["professora"] }, a2.id)).toBe(false);
    expect(await podeVerCliente(db, { id: prof.id, papeis: [] }, a1.id)).toBe(false);
  });
  test("professoraId vazio não vira 'sem filtro'", async () => {
    const { t1, a1 } = await cenario();
    await mat(a1.id, t1.id);
    // "" não é uuid: o banco recusa a consulta (falha fechada) em vez de listar todo mundo.
    await expect(buscarClientes(db, { professoraId: "" })).rejects.toThrow();
  });
  test("matrícula encerrada no passado tira o acesso", async () => {
    const { prof, t1, a1 } = await cenario();
    const m = await mat(a1.id, t1.id);
    await encerrarMatricula(db, m.id, "2020-02-01");
    expect(await buscarClientes(db, { professoraId: prof.id })).toHaveLength(0);
    expect(await clienteDaProfessora(db, a1.id, prof.id)).toBe(false);
  });
  test("reposição encaixada futura na turma dela dá acesso; passada não", async () => {
    const { prof, t1, t2, a2 } = await cenario();
    const hOrig = await adicionarHorario(db, t2.id, { diaSemana: 1, inicio: "08:00", fim: "09:00" });
    const h = await adicionarHorario(db, t1.id, { diaSemana: 2, inicio: "08:00", fim: "09:00" });
    const [orig] = await db.insert(aulas).values({ horarioId: hOrig.id, data: "2020-01-06" }).returning();
    const [passada, futura] = await db
      .insert(aulas)
      .values([{ horarioId: h.id, data: "2020-01-07" }, { horarioId: h.id, data: "2999-01-07" }])
      .returning();
    const [r] = await db
      .insert(reposicoes)
      .values({ clienteId: a2.id, origemAulaId: orig.id, validaAte: "2999-02-01", aulaId: passada.id })
      .returning();
    expect(await clienteDaProfessora(db, a2.id, prof.id)).toBe(false);
    await db.update(reposicoes).set({ aulaId: futura.id }).where(eq(reposicoes.id, r.id));
    expect(await clienteDaProfessora(db, a2.id, prof.id)).toBe(true);
    expect((await buscarClientes(db, { professoraId: prof.id })).map((c) => c.id)).toEqual([a2.id]);
  });
});

describe("foto", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

  test("grava JPEG, recusa outro formato e tamanho acima do limite", async () => {
    const c = await criarCliente(db, base);
    expect(c.temFoto).toBe(false);
    await definirFoto(db, c.id, jpeg);
    const f = (await fotoDoCliente(db, c.id))!;
    expect(f.tipo).toBe("image/jpeg");
    expect(Array.from(f.bytes)).toEqual(Array.from(jpeg));
    expect(f.em).toBeInstanceOf(Date);
    const lido = (await buscarCliente(db, c.id))!;
    expect(lido.temFoto).toBe(true);
    expect(lido.fotoEm).toBeInstanceOf(Date);
    await expect(definirFoto(db, c.id, new Uint8Array([0x47, 0x49, 0x46]))).rejects.toThrow("Foto inválida");
    const grande = new Uint8Array(FOTO_MAX_BYTES + 1);
    grande.set([0xff, 0xd8, 0xff]);
    await expect(definirFoto(db, c.id, grande)).rejects.toThrow("Foto muito grande");
  });
  test("aceita PNG", async () => {
    const c = await criarCliente(db, base);
    await definirFoto(db, c.id, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]));
    expect((await fotoDoCliente(db, c.id))!.tipo).toBe("image/png");
  });
  test("cliente inexistente", async () => {
    await expect(definirFoto(db, "00000000-0000-0000-0000-000000000000", jpeg)).rejects.toThrow("Cliente não encontrado");
  });
  test("buscarClientes, buscarCliente e editarCliente não carregam os bytes da foto", async () => {
    const c = await criarCliente(db, base);
    await definirFoto(db, c.id, jpeg);
    const [l] = await buscarClientes(db, {});
    expect(l).not.toHaveProperty("foto");
    expect(l.temFoto).toBe(true);
    expect(await buscarCliente(db, c.id)).not.toHaveProperty("foto");
    const e = await editarCliente(db, c.id, base);
    expect(e).not.toHaveProperty("foto");
    expect(e.temFoto).toBe(true);
  });
  test("removerFoto", async () => {
    const c = await criarCliente(db, base);
    await definirFoto(db, c.id, jpeg);
    await removerFoto(db, c.id);
    expect(await fotoDoCliente(db, c.id)).toBeNull();
    const lido = (await buscarCliente(db, c.id))!;
    expect(lido.temFoto).toBe(false);
    expect(lido.fotoEm).toBeNull();
  });
});

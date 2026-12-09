import { beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import { exerciciosCatalogo } from "@/db/schema";
import { criarCliente, definirClienteAtivo } from "@/lib/clientes";
import {
  buscarPorToken,
  criarExercicio,
  editarExercicio,
  encerrarPrescricao,
  listarExercicios,
  marcarFeito,
  novoLink,
  prescrever,
  prescricoesDoCliente,
} from "@/lib/exercicios";
import { anonimizarCliente, dadosDoCliente, motivosParaGuardar } from "@/lib/lgpd";
import { criarUsuario } from "@/lib/usuarios";
import { enviarExercicios, listarMensagens, type Enviar } from "@/lib/whatsapp";
import { criarDbTeste } from "./helpers/db";

let db: Db;
let fisio: { id: string };
let cli: { id: string };
let ex: { id: string }[];

const HOJE = "2026-12-09";

beforeEach(async () => {
  db = await criarDbTeste();
  fisio = await criarUsuario(db, { nome: "Rute Barcelos", email: "r@x.com", senha: "12345678", crefito: "399441-F", papeis: ["fisioterapeuta"] });
  cli = await criarCliente(db, { nome: "Carla Mendes", telefone: "34999990000", aceitaWhatsapp: true, consentimento: true });
  await db.delete(exerciciosCatalogo); // o banco de teste já vem com os exemplos da migration
  ex = [
    await criarExercicio(db, { nome: "Ponte", descricao: "Suba o quadril", seriesPadrao: "3 x 10", videoUrl: "https://youtu.be/x" }),
    await criarExercicio(db, { nome: "Gato e camelo", seriesPadrao: "2 x 10" }),
  ];
}, 60000);

const erro = (p: Promise<unknown>) => p.then(() => "ok", (e: Error) => e.message);
const receita = (extra: Record<string, unknown> = {}) =>
  prescrever(db, fisio.id, cli.id, { itens: [{ exercicioId: ex[0].id }, { exercicioId: ex[1].id, series: "1 x 15" }], orientacoes: "Sem dor", dias: 14, ...extra }, HOJE);

test("catálogo: valida link do vídeo; desativado some da lista", async () => {
  expect(await erro(criarExercicio(db, { nome: "X1", videoUrl: "http://inseguro" }))).toBe("Link do vídeo inválido (use https://)");
  await editarExercicio(db, ex[1].id, { nome: "Gato e camelo", ativo: false });
  expect((await listarExercicios(db)).map((e) => e.nome)).toEqual(["Ponte"]);
  expect(await listarExercicios(db, { inativos: true })).toHaveLength(2);
});

test("prescrição assinada copia o catálogo; nova encerra a anterior e derruba o link antigo", async () => {
  const sem = await criarUsuario(db, { nome: "Sem Crefito", email: "s@x.com", senha: "12345678", papeis: ["admin"] });
  expect(await erro(prescrever(db, sem.id, cli.id, { itens: [{ exercicioId: ex[0].id }], dias: 14 }, HOJE))).toBe("Cadastre o CREFITO antes de prescrever");
  expect(await erro(prescrever(db, fisio.id, cli.id, { itens: [], dias: 14 }, HOJE))).toBe("Escolha pelo menos um exercício");
  expect(await erro(prescrever(db, fisio.id, cli.id, { itens: [{ exercicioId: ex[0].id }], dias: 5 }, HOJE))).toBe("Validade inválida");

  const { prescricao: p1, token: t1 } = await receita();
  expect(p1).toMatchObject({ profissionalNome: "Rute Barcelos", profissionalCrefito: "399441-F", validaAte: "2026-12-22" });
  await editarExercicio(db, ex[0].id, { nome: "Ponte mudada", seriesPadrao: "5 x 5" });
  const [lista] = await prescricoesDoCliente(db, cli.id, HOJE);
  expect(lista.itens.map((i) => [i.nome, i.series])).toEqual([["Ponte", "3 x 10"], ["Gato e camelo", "1 x 15"]]);

  const { token: t2 } = await receita();
  expect(await buscarPorToken(db, t1, HOJE)).toBeNull();
  expect((await buscarPorToken(db, t2, HOJE))!.itens).toHaveLength(2);
  const todas = await prescricoesDoCliente(db, cli.id, HOJE);
  expect(todas.map((p) => p.vigente)).toEqual([true, false]);
});

test("link público: fiz hoje uma vez por dia, semana, expira na validade e ao encerrar", async () => {
  const { prescricao, token } = await receita({ dias: 7 });
  let v = (await buscarPorToken(db, token, HOJE))!;
  expect([v.primeiroNome, v.fezHoje, v.expirada, v.profissionalCrefito]).toEqual(["Carla", false, false, "399441-F"]);
  await marcarFeito(db, token, HOJE);
  await marcarFeito(db, token, HOJE);
  await marcarFeito(db, token, "2026-12-11");
  v = (await buscarPorToken(db, token, "2026-12-11"))!;
  expect(v.semana.filter((d) => d.fez).map((d) => d.data)).toEqual(["2026-12-09", "2026-12-11"]);
  expect((await prescricoesDoCliente(db, cli.id, HOJE))[0].feitos).toEqual(["2026-12-09", "2026-12-11"]);
  expect(await erro(marcarFeito(db, token, "2026-12-16"))).toBe("Este link expirou");
  expect((await buscarPorToken(db, token, "2026-12-16"))!.expirada).toBe(true);
  expect(await erro(marcarFeito(db, "x".repeat(32), HOJE))).toBe("Link inválido");

  const novo = await novoLink(db, prescricao.id, HOJE);
  expect(await buscarPorToken(db, token, HOJE)).toBeNull();
  await encerrarPrescricao(db, prescricao.id);
  expect(await buscarPorToken(db, novo, HOJE)).toBeNull();
  expect(await erro(novoLink(db, prescricao.id, HOJE))).toBe("Prescrição encerrada ou vencida");
});

test("WhatsApp manda link novo sem dado de saúde na URL; quem não quer WhatsApp é recusado", async () => {
  const enviadas: string[] = [];
  const api: Enviar = async (_n, t) => {
    enviadas.push(t);
    return { id: "1" };
  };
  const { prescricao, token } = await receita();
  await enviarExercicios(db, api, prescricao.id, "https://sistema.x/", fisio.id);
  expect(enviadas[0]).toMatch(/Carla! Seus exercícios para fazer em casa, passados por Rute, estão neste link \(vale até 22\/12\/2026\): https:\/\/sistema\.x\/e\/[A-Za-z0-9_-]{32}\n/);
  const novo = /\/e\/([A-Za-z0-9_-]{32})/.exec(enviadas[0])![1];
  expect(novo).not.toBe(token);
  expect(await buscarPorToken(db, novo, HOJE)).not.toBeNull();
  expect((await listarMensagens(db))[0].tipo).toBe("exercicios");
  const b = await criarCliente(db, { nome: "Bia", telefone: "34999990001", aceitaWhatsapp: false, consentimento: true });
  const { prescricao: pb } = await prescrever(db, fisio.id, b.id, { itens: [{ exercicioId: ex[0].id }], dias: 7 }, HOJE);
  expect(await erro(enviarExercicios(db, api, pb.id, "https://x", fisio.id))).toBe("Cliente não quer receber WhatsApp");
});

test("LGPD: prescrição entra na cópia (saúde) e segura a identificação; apagar derruba o link", async () => {
  const { token } = await receita();
  const d = (await dadosDoCliente(db, cli.id, { comSaude: true }))!;
  const saude = d.saude as { exerciciosParaCasa: { exercicios: unknown[]; tokenHash?: unknown }[] };
  expect(saude.exerciciosParaCasa[0].exercicios).toHaveLength(2);
  expect(saude.exerciciosParaCasa[0]).not.toHaveProperty("tokenHash");
  expect(await motivosParaGuardar(db, cli.id)).toEqual(["prontuário de fisioterapia"]);
  await definirClienteAtivo(db, cli.id, false);
  expect(await anonimizarCliente(db, cli.id, fisio.id)).toEqual({ guardouIdentificacao: true });
  expect(await buscarPorToken(db, token, HOJE)).toBeNull();
});

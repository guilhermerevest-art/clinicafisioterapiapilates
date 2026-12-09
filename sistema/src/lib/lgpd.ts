import { and, asc, desc, eq, getTableColumns, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import {
  aceitesDocumento,
  acessosProntuario,
  adendosAvaliacao,
  anamneses,
  adendosProntuario,
  atendimentos,
  avaliacoesFuncionais,
  checkins,
  clientes,
  cobrancas,
  consentimentos,
  contatosFalta,
  exportacoes,
  feitosExercicio,
  itensPrescricao,
  interessados,
  listaEspera,
  matriculas,
  medidasAvaliacao,
  mensagensWhatsapp,
  pacotes,
  pagamentos,
  planos,
  planosCliente,
  prescricoesExercicio,
  presencas,
  registrosProntuario,
  reposicoes,
  testesCatalogo,
  turmaHorarios,
  turmas,
  usuarios,
  aulas,
} from "@/db/schema";
import { TERMO_VERSAO } from "./clientes";
import { hojeISO } from "./datas";

// Etapa 12: ferramentas de LGPD (direito de acesso, eliminação/anonimização e histórico de consentimento).

const uuidOk = (id: string) => z.uuid().safeParse(id).success;

// ---------- Consentimento ----------

export const ROTULO_CONSENTIMENTO: Record<string, string> = {
  termo: "Termo de uso de dados",
  biometria: "Reconhecimento do rosto",
  whatsapp: "Mensagens por WhatsApp",
};

export async function historicoConsentimentos(db: Db, clienteId: string) {
  if (!uuidOk(clienteId)) return [];
  return db
    .select({ ...getTableColumns(consentimentos), registradoPorNome: usuarios.nome })
    .from(consentimentos)
    .leftJoin(usuarios, eq(usuarios.id, consentimentos.registradoPor))
    .where(eq(consentimentos.clienteId, clienteId))
    .orderBy(desc(consentimentos.em));
}

/** Cliente leu e aceitou a versão atual do termo (quando o termo muda). */
export async function renovarTermo(db: Db, clienteId: string, usuarioId: string): Promise<void> {
  if (!uuidOk(clienteId)) throw new Error("Cliente não encontrado");
  const em = new Date();
  const r = await db
    .update(clientes)
    .set({ consentimentoEm: em, consentimentoVersao: TERMO_VERSAO })
    .where(and(eq(clientes.id, clienteId), isNull(clientes.anonimizadoEm)))
    .returning({ id: clientes.id });
  if (!r.length) throw new Error("Cliente não encontrado");
  await db.insert(consentimentos).values({ clienteId, tipo: "termo", acao: "aceite", versao: TERMO_VERSAO, registradoPor: usuarioId, em });
}

export async function resumoLgpd(db: Db) {
  const [r] = await db
    .select({
      ativos: sql<number>`count(*) FILTER (WHERE ${clientes.ativo})::int`,
      termoAntigo: sql<number>`count(*) FILTER (WHERE ${clientes.ativo} AND ${clientes.consentimentoVersao} <> ${TERMO_VERSAO})::int`,
      biometria: sql<number>`count(*) FILTER (WHERE ${clientes.biometriaConsentimentoEm} IS NOT NULL)::int`,
      semWhatsapp: sql<number>`count(*) FILTER (WHERE ${clientes.ativo} AND NOT ${clientes.aceitaWhatsapp})::int`,
      inativos: sql<number>`count(*) FILTER (WHERE NOT ${clientes.ativo} AND ${clientes.anonimizadoEm} IS NULL)::int`,
      anonimizados: sql<number>`count(*) FILTER (WHERE ${clientes.anonimizadoEm} IS NOT NULL)::int`,
    })
    .from(clientes);
  return r;
}

export async function clientesComTermoAntigo(db: Db) {
  return db
    .select({ id: clientes.id, nome: clientes.nome, versao: clientes.consentimentoVersao, em: clientes.consentimentoEm })
    .from(clientes)
    .where(and(eq(clientes.ativo, true), ne(clientes.consentimentoVersao, TERMO_VERSAO)))
    .orderBy(asc(clientes.nome));
}

export async function ultimasExportacoes(db: Db, limite = 20) {
  return db
    .select({ id: exportacoes.id, tipo: exportacoes.tipo, de: exportacoes.de, ate: exportacoes.ate, em: exportacoes.em, usuario: usuarios.nome, cliente: clientes.nome, clienteId: exportacoes.clienteId })
    .from(exportacoes)
    .innerJoin(usuarios, eq(usuarios.id, exportacoes.usuarioId))
    .leftJoin(clientes, eq(clientes.id, exportacoes.clienteId))
    .orderBy(desc(exportacoes.em))
    .limit(limite);
}

// ---------- Direito de acesso: todos os dados de um cliente ----------

/** Tudo o que o sistema guarda sobre o cliente. Prontuário e evolução só com comSaude (quem pode ver prontuário). */
export async function dadosDoCliente(db: Db, clienteId: string, opts: { comSaude: boolean }) {
  if (!uuidOk(clienteId)) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { foto: _f, biometriaDescritor: _b, nomeBusca: _n, ...cad } = getTableColumns(clientes);
  const [c] = await db
    .select({ ...cad, temFoto: sql<boolean>`${clientes.foto} IS NOT NULL`, temBiometria: sql<boolean>`${clientes.biometriaDescritor} IS NOT NULL` })
    .from(clientes)
    .where(eq(clientes.id, clienteId));
  if (!c) return null;
  const doCliente = <T extends { clienteId: unknown }>(t: T) => eq(t.clienteId as typeof clientes.id, clienteId);

  const [
    consent,
    mats,
    pres,
    reps,
    espera,
    pacs,
    ats,
    pls,
    cobs,
    pags,
    msgs,
    chks,
    contatos,
    acessos,
    inter,
  ] = await Promise.all([
    historicoConsentimentos(db, clienteId),
    db.select({ turma: turmas.nome, inicio: matriculas.inicio, fim: matriculas.fim, formaPagamento: matriculas.formaPagamento }).from(matriculas).innerJoin(turmas, eq(turmas.id, matriculas.turmaId)).where(doCliente(matriculas)).orderBy(asc(matriculas.inicio)),
    db.select({ data: aulas.data, inicio: turmaHorarios.inicio, turma: turmas.nome, status: presencas.status }).from(presencas).innerJoin(aulas, eq(aulas.id, presencas.aulaId)).innerJoin(turmaHorarios, eq(turmaHorarios.id, aulas.horarioId)).innerJoin(turmas, eq(turmas.id, turmaHorarios.turmaId)).where(doCliente(presencas)).orderBy(asc(aulas.data)),
    db.select({ validaAte: reposicoes.validaAte, criadoEm: reposicoes.criadoEm, usada: sql<boolean>`${reposicoes.aulaId} IS NOT NULL` }).from(reposicoes).where(doCliente(reposicoes)),
    db.select({ turma: turmas.nome, entrou: listaEspera.criadoEm, saiu: listaEspera.saiuEm, motivo: listaEspera.motivoSaida }).from(listaEspera).innerJoin(turmas, eq(turmas.id, listaEspera.turmaId)).where(doCliente(listaEspera)),
    db.select({ sessoes: pacotes.sessoes, valorCentavos: pacotes.valorCentavos, inicio: pacotes.inicio, validoAte: pacotes.validoAte }).from(pacotes).where(doCliente(pacotes)),
    db.select({ data: atendimentos.data, inicio: atendimentos.inicio, fim: atendimentos.fim, tipo: atendimentos.tipo, status: atendimentos.status, profissional: usuarios.nome }).from(atendimentos).innerJoin(usuarios, eq(usuarios.id, atendimentos.profissionalId)).where(doCliente(atendimentos)).orderBy(asc(atendimentos.data)),
    db.select({ plano: planos.nome, inicio: planosCliente.inicio, fim: planosCliente.fim, valorCentavos: planosCliente.valorCentavos, diaVencimento: planosCliente.diaVencimento, status: planosCliente.status, motivoCancelamento: planosCliente.motivoCancelamento }).from(planosCliente).innerJoin(planos, eq(planos.id, planosCliente.planoId)).where(doCliente(planosCliente)),
    db.select({ descricao: cobrancas.descricao, vencimento: cobrancas.vencimento, valorCentavos: cobrancas.valorCentavos, descontoCentavos: cobrancas.descontoCentavos, canceladaEm: cobrancas.canceladaEm }).from(cobrancas).where(doCliente(cobrancas)).orderBy(asc(cobrancas.vencimento)),
    db.select({ data: pagamentos.data, valorCentavos: pagamentos.valorCentavos, forma: pagamentos.forma, estornadoEm: pagamentos.estornadoEm }).from(pagamentos).where(doCliente(pagamentos)).orderBy(asc(pagamentos.data)),
    db.select({ tipo: mensagensWhatsapp.tipo, telefone: mensagensWhatsapp.telefone, texto: mensagensWhatsapp.texto, status: mensagensWhatsapp.status, criadoEm: mensagensWhatsapp.criadoEm }).from(mensagensWhatsapp).where(doCliente(mensagensWhatsapp)).orderBy(asc(mensagensWhatsapp.criadoEm)),
    db.select({ data: checkins.data, origem: checkins.origem, plataforma: checkins.plataforma }).from(checkins).where(doCliente(checkins)).orderBy(asc(checkins.data)),
    db.select({ meio: contatosFalta.meio, observacao: contatosFalta.observacao, em: contatosFalta.em, por: usuarios.nome }).from(contatosFalta).innerJoin(usuarios, eq(usuarios.id, contatosFalta.usuarioId)).where(doCliente(contatosFalta)),
    db.select({ em: acessosProntuario.em, usuario: usuarios.nome }).from(acessosProntuario).innerJoin(usuarios, eq(usuarios.id, acessosProntuario.usuarioId)).where(doCliente(acessosProntuario)).orderBy(desc(acessosProntuario.em)),
    db.select({ origem: interessados.origem, criadoEm: interessados.criadoEm }).from(interessados).where(eq(interessados.clienteId, clienteId)),
  ]);

  let saude: unknown = "Não incluído: quem gerou esta cópia não tem acesso ao prontuário.";
  if (opts.comSaude) {
    const regs = await db.select().from(registrosProntuario).where(doCliente(registrosProntuario)).orderBy(asc(registrosProntuario.criadoEm));
    const ads = regs.length ? await db.select().from(adendosProntuario).where(inArray(adendosProntuario.registroId, regs.map((r) => r.id))) : [];
    const avs = await db.select().from(avaliacoesFuncionais).where(doCliente(avaliacoesFuncionais)).orderBy(asc(avaliacoesFuncionais.data));
    const ids = avs.map((a) => a.id);
    const [meds, adsAv] = ids.length
      ? await Promise.all([
          db.select({ avaliacaoId: medidasAvaliacao.avaliacaoId, teste: testesCatalogo.nome, unidade: testesCatalogo.unidade, lado: medidasAvaliacao.lado, valorNumero: medidasAvaliacao.valorNumero, valorTexto: medidasAvaliacao.valorTexto }).from(medidasAvaliacao).innerJoin(testesCatalogo, eq(testesCatalogo.id, medidasAvaliacao.testeId)).where(inArray(medidasAvaliacao.avaliacaoId, ids)),
          db.select().from(adendosAvaliacao).where(inArray(adendosAvaliacao.avaliacaoId, ids)),
        ])
      : [[], []];
    const semIds = <T extends Record<string, unknown>>(o: T) =>
      Object.fromEntries(Object.entries(o).filter(([k]) => !["id", "clienteId", "profissionalId", "atendimentoId", "arquivadoPor", "registroId", "avaliacaoId", "tokenHash", "exercicioId", "prescricaoId"].includes(k)));
    const prescs = await db.select().from(prescricoesExercicio).where(doCliente(prescricoesExercicio)).orderBy(asc(prescricoesExercicio.criadoEm));
    const pids = prescs.map((p) => p.id);
    const [itensP, feitosP] = pids.length
      ? await Promise.all([
          db.select().from(itensPrescricao).where(inArray(itensPrescricao.prescricaoId, pids)).orderBy(asc(itensPrescricao.ordem)),
          db.select().from(feitosExercicio).where(inArray(feitosExercicio.prescricaoId, pids)).orderBy(asc(feitosExercicio.data)),
        ])
      : [[], []];
    const anams = await db.select().from(anamneses).where(doCliente(anamneses)).orderBy(asc(anamneses.criadoEm));
    saude = {
      anamnese: anams.map((a) => ({ dados: a.dados, preenchidaPor: a.autorNome, crefito: a.autorCrefito, em: a.criadoEm })),
      exerciciosParaCasa: prescs.map((p) => ({
        ...semIds(p),
        exercicios: itensP.filter((i) => i.prescricaoId === p.id).map(semIds),
        diasFeitos: feitosP.filter((f) => f.prescricaoId === p.id).map((f) => f.data),
      })),
      prontuario: regs.map((r) => ({ ...semIds(r), adendos: ads.filter((a) => a.registroId === r.id).map(semIds) })),
      evolucaoPilates: avs.map((a) => ({
        ...semIds(a),
        medidas: meds.filter((m) => m.avaliacaoId === a.id).map(semIds),
        adendos: adsAv.filter((x) => x.avaliacaoId === a.id).map(semIds),
      })),
    };
  }

  return {
    geradoEm: new Date().toISOString(),
    controlador: "Rute Barcelos Fisioterapia & Pilates",
    cadastro: c,
    consentimentos: consent.map(({ tipo, acao, versao, em, registradoPorNome }) => ({ tipo, acao, versao, em, registradoPor: registradoPorNome })),
    pilates: { matriculas: mats, presencas: pres, reposicoes: reps, listaEspera: espera, checkins: chks },
    fisioterapia: { atendimentos: ats, pacotes: pacs },
    financeiro: { planos: pls, cobrancas: cobs, pagamentos: pags },
    comunicacao: { mensagensWhatsapp: msgs, contatosAposFalta: contatos },
    saude,
    acessosAoProntuario: acessos,
    origem: inter,
  };
}

export async function registrarExportacaoCliente(db: Db, usuarioId: string, clienteId: string, hoje = hojeISO()) {
  await db.insert(exportacoes).values({ usuarioId, tipo: "dados_cliente", de: hoje, ate: hoje, clienteId });
}

// ---------- Eliminação a pedido do titular ----------

/**
 * O que precisa ficar: prontuário e evolução (COFFITO: guarda do prontuário identificado) e
 * financeiro (obrigação fiscal). Com isso, nome, CPF e nascimento ficam; sem isso, o nome também sai.
 */
export async function motivosParaGuardar(db: Db, clienteId: string): Promise<string[]> {
  const um = async (t: typeof registrosProntuario | typeof avaliacoesFuncionais | typeof pagamentos | typeof cobrancas | typeof prescricoesExercicio) =>
    (await db.select({ id: t.id }).from(t).where(eq(t.clienteId, clienteId)).limit(1)).length > 0;
  const [pront, aval, pag, cob, presc] = await Promise.all([um(registrosProntuario), um(avaliacoesFuncionais), um(pagamentos), um(cobrancas), um(prescricoesExercicio)]);
  return [
    ...(pront || presc ? ["prontuário de fisioterapia"] : []),
    ...(aval ? ["avaliações de Pilates"] : []),
    ...(pag || cob ? ["registros financeiros"] : []),
  ];
}

/**
 * Apaga os dados pessoais de um cliente inativo (pedido do titular). Contato, foto, biometria, observações,
 * anamnese e mensagens saem sempre. Se há registro que a lei manda guardar, ficam só nome, CPF e nascimento
 * para identificar esses registros; senão o nome vira "Cliente anonimizado". Não tem volta.
 */
export async function anonimizarCliente(db: Db, clienteId: string, usuarioId: string): Promise<{ guardouIdentificacao: boolean }> {
  if (!uuidOk(clienteId)) throw new Error("Cliente não encontrado");
  const [c] = await db.select({ ativo: clientes.ativo, anon: clientes.anonimizadoEm }).from(clientes).where(eq(clientes.id, clienteId));
  if (!c) throw new Error("Cliente não encontrado");
  if (c.anon) throw new Error("Cliente já anonimizado");
  if (c.ativo) throw new Error("Inative o cliente antes");
  const [{ futuro }] = await db
    .select({ futuro: sql<number>`count(*)::int` })
    .from(atendimentos)
    .where(and(eq(atendimentos.clienteId, clienteId), sql`${atendimentos.data} >= ${hojeISO()}`, inArray(atendimentos.status, ["agendado", "confirmado"])));
  if (futuro) throw new Error("Cliente tem atendimento marcado");
  const guardar = (await motivosParaGuardar(db, clienteId)).length > 0;
  const rotulo = `Cliente anonimizado ${clienteId.slice(0, 8)}`;
  await db.transaction(async (tx) => {
    await tx
      .update(clientes)
      .set({
        ...(guardar ? {} : { nome: rotulo, nomeBusca: rotulo.toLowerCase(), cpf: null, nascimento: null }),
        telefone: "",
        email: null,
        endereco: null,
        contatoEmergencia: null,
        observacoes: null,
        anamnesePilates: null,
        aceitaWhatsapp: false,
        foto: null,
        fotoEm: null,
        biometriaDescritor: null,
        biometriaConsentimentoEm: null,
        gympassId: null,
        anonimizadoEm: new Date(),
      })
      .where(eq(clientes.id, clienteId));
    await tx.delete(mensagensWhatsapp).where(eq(mensagensWhatsapp.clienteId, clienteId));
    await tx.delete(anamneses).where(eq(anamneses.clienteId, clienteId));
    // Link dos exercícios para de funcionar; a prescrição fica (é registro clínico).
    await tx.update(prescricoesExercicio).set({ tokenHash: null, encerradaEm: sql`coalesce(${prescricoesExercicio.encerradaEm}, now())` }).where(eq(prescricoesExercicio.clienteId, clienteId));
    // Link de documento pendente para de funcionar; o aceite já feito fica (é prova do contrato).
    await tx.update(aceitesDocumento).set({ tokenHash: null }).where(eq(aceitesDocumento.clienteId, clienteId));
    await tx.update(contatosFalta).set({ observacao: null }).where(eq(contatosFalta.clienteId, clienteId));
    await tx.update(listaEspera).set({ saiuEm: new Date(), motivoSaida: "desistiu" }).where(and(eq(listaEspera.clienteId, clienteId), isNull(listaEspera.saiuEm)));
    await tx.update(interessados).set({ nome: rotulo, telefone: "", observacao: null }).where(eq(interessados.clienteId, clienteId));
    await tx.insert(consentimentos).values({ clienteId, tipo: "termo", acao: "revogacao", registradoPor: usuarioId });
  });
  return { guardouIdentificacao: guardar };
}

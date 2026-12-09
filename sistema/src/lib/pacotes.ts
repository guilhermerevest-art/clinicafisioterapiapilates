import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { atendimentos, clientes, pacotes } from "@/db/schema";
import { dataISO, hojeISO } from "./datas";
import { centavos } from "./dinheiro";
import { cobrarPacote } from "./planos";
import type { Tx } from "./travas";

export type Pacote = typeof pacotes.$inferSelect;
export type PacoteComSaldo = Pacote & { usadas: number; saldo: number; vigente: boolean };

const novoSchema = z.object({
  clienteId: z.string({ error: "Cliente não encontrado" }).pipe(z.uuid("Cliente não encontrado")),
  sessoes: z.coerce.number({ error: "Número de sessões inválido" }).int("Número de sessões inválido")
    .min(1, "Número de sessões inválido").max(100, "Número de sessões inválido"),
  valor: z.string({ error: "Valor inválido" }),
  inicio: dataISO("Data de início inválida"),
  validoAte: z.union([z.literal("").transform(() => undefined), dataISO("Validade inválida")]).optional(),
});

export async function criarPacote(
  db: Db,
  dados: unknown,
  cobranca?: { parcelas: unknown; primeiroVencimento: unknown },
): Promise<Pacote> {
  const r = novoSchema.safeParse(dados);
  if (!r.success) throw new Error(r.error.issues[0].message);
  const d = r.data;
  const valor = centavos(d.valor);
  if (valor === null) throw new Error("Valor inválido");
  if (d.validoAte && d.validoAte < d.inicio) throw new Error("Validade inválida");
  const [c] = await db.select({ id: clientes.id }).from(clientes).where(eq(clientes.id, d.clienteId));
  if (!c) throw new Error("Cliente não encontrado");
  return db.transaction(async (tx) => {
    const [p] = await tx
      .insert(pacotes)
      .values({ clienteId: d.clienteId, sessoes: d.sessoes, valorCentavos: valor, inicio: d.inicio, validoAte: d.validoAte ?? null })
      .returning();
    // Cobrança na contratação (financeiro): à vista ou parcelado. Sem "parcelas", não gera.
    if (cobranca) await cobrarPacote(tx, p.id, cobranca);
    return p;
  });
}

const vale = (p: Pacote, data: string) => p.inicio <= data && (p.validoAte === null || p.validoAte >= data);

async function comSaldo(db: Db | Tx, lista: Pacote[]): Promise<(Pacote & { usadas: number; saldo: number })[]> {
  if (lista.length === 0) return [];
  const usos = await db
    .select({ pacoteId: atendimentos.pacoteId, n: sql<number>`count(*)::int` })
    .from(atendimentos)
    .where(eq(atendimentos.clienteId, lista[0].clienteId))
    .groupBy(atendimentos.pacoteId);
  return lista.map((p) => {
    const usadas = usos.find((u) => u.pacoteId === p.id)?.n ?? 0;
    return { ...p, usadas, saldo: p.sessoes - usadas };
  });
}

const maisAntigoPrimeiro = [asc(pacotes.inicio), asc(pacotes.criadoEm)];

export async function pacotesDoCliente(db: Db, clienteId: string, hoje: string = hojeISO()): Promise<PacoteComSaldo[]> {
  if (!z.uuid().safeParse(clienteId).success) return [];
  const lista = await db.select().from(pacotes).where(eq(pacotes.clienteId, clienteId)).orderBy(...maisAntigoPrimeiro);
  return (await comSaldo(db, lista)).map((p) => ({ ...p, vigente: p.saldo > 0 && vale(p, hoje) }));
}

/** Trava os pacotes da cliente e devolve o id do vigente mais antigo na data, ou null (atendimento avulso). */
export async function pacoteParaDebito(tx: Tx, clienteId: string, data: string): Promise<string | null> {
  const lista = await tx.select().from(pacotes).where(eq(pacotes.clienteId, clienteId)).orderBy(...maisAntigoPrimeiro).for("update");
  const p = (await comSaldo(tx, lista)).find((x) => x.saldo > 0 && vale(x, data));
  return p?.id ?? null;
}

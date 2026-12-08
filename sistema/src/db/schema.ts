import { boolean, date, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const usuarios = pgTable("usuarios", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  email: text("email").notNull().unique(),
  senhaHash: text("senha_hash").notNull(),
  crefito: text("crefito"),
  papeis: text("papeis").array().notNull(),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const clientes = pgTable("clientes", {
  id: uuid("id").primaryKey().defaultRandom(),
  nome: text("nome").notNull(),
  nomeBusca: text("nome_busca").notNull(),
  cpf: text("cpf").unique(),
  nascimento: date("nascimento"),
  telefone: text("telefone").notNull(),
  email: text("email"),
  endereco: text("endereco"),
  contatoEmergencia: text("contato_emergencia"),
  observacoes: text("observacoes"),
  anamnesePilates: text("anamnese_pilates"),
  aceitaWhatsapp: boolean("aceita_whatsapp").notNull().default(true),
  consentimentoEm: timestamp("consentimento_em", { withTimezone: true }).notNull(),
  consentimentoVersao: text("consentimento_versao").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

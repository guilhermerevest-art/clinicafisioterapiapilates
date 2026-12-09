# Etapa 4: Prontuário e log de acesso

**Spec:** desenho 7.6 e roteiro, seção 4. Feito em 2026-12-09.

## Decisões

- **Um registro por atendimento** (`registros_prontuario`): consulta gera **avaliação** (queixa principal
  obrigatória, histórico, exame físico, diagnóstico cinésio-funcional, objetivos, plano de tratamento);
  sessão gera **evolução** (texto livre). Só atendimento `realizado`; depois de registrado ele não sai de
  `realizado`.
- **Assinatura:** nome e CREFITO da profissional são copiados no registro e no adendo. Precisa ser
  fisioterapeuta ativa com CREFITO. Registra a profissional do atendimento; a admin (prontuario:todos)
  registra qualquer um.
- **Sem edição e sem exclusão**, garantido também no banco (gatilhos da migration 0008): correção vira
  **adendo** assinado; o registro só pode ser **arquivado** (com motivo, pela autora ou pela admin) e
  continua visível em "Mostrar arquivados".
- **Acesso:** admin vê todos; fisioterapeuta vê pacientes com quem tem ou já teve atendimento (7.2);
  professora não vê. Anamnese de Pilates continua no cadastro do cliente (visível à professora).
- **Log de acesso** (`acessos_prontuario`): cada abertura de `/clientes/[id]/prontuario` grava quem,
  quando e de qual cliente; recarregar no mesmo minuto não duplica. Links para o prontuário sem prefetch,
  para não gravar acesso que ninguém fez. Tela `/prontuario/acessos` só para a admin.
- **Meus pacientes:** `/prontuario`, com o número de atendimentos realizados ainda sem registro. Entrada
  pela Agenda ("Meus pacientes"/"Pacientes"), pela ficha do cliente e pelo atendimento.
- Já existiam antes: CREFITO no usuário e anamnese de Pilates no cliente.

## Migrations

`0007_prontuario` (tabelas) e `0008_prontuario_imutavel` (SQL próprio, gerado com
`drizzle-kit generate --custom`: gatilhos que barram UPDATE/DELETE). Ambas aditivas.

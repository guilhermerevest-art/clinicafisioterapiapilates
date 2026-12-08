"use client";

export function BotaoImprimir() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center rounded bg-escuro px-4 py-2 text-sm text-fundo print:hidden"
    >
      Imprimir / salvar PDF
    </button>
  );
}

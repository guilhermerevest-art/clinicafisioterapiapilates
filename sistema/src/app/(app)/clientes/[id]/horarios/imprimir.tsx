"use client";

export function BotaoImprimir() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="btn-escuro print:hidden"
    >
      Imprimir / salvar PDF
    </button>
  );
}

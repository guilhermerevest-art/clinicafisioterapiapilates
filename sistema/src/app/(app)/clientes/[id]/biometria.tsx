"use client";

import { useState, useTransition, type ChangeEvent } from "react";
import { lerRosto } from "@/lib/rosto-navegador";
import { revogarBiometriaAction, salvarBiometriaAction } from "../actions";

const botao = "btn-secundario focus-within:ring-2 focus-within:ring-dourado-escuro focus-within:ring-offset-2 focus-within:ring-offset-fundo";

async function imagemDe(src: string | Blob): Promise<HTMLImageElement> {
  const img = new window.Image();
  img.src = typeof src === "string" ? src : URL.createObjectURL(src);
  await img.decode();
  return img;
}

// Consentimento específico (LGPD art. 11, I) e cadastro do rosto. A foto é lida só no navegador.
export function Biometria({
  clienteId,
  cadastrada,
  em,
  fotoUrl,
}: {
  clienteId: string;
  cadastrada: boolean;
  em: string | null;
  fotoUrl: string | null;
}) {
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [pendente, iniciar] = useTransition();

  async function cadastrar(fonte: string | Blob) {
    setErro(null);
    setLendo(true);
    try {
      const leitura = await lerRosto(await imagemDe(fonte));
      if (!leitura) return setErro("Nenhum rosto encontrado. Use uma foto de frente, bem iluminada.");
      iniciar(async () => {
        const r = await salvarBiometriaAction(clienteId, leitura.descritor);
        if (r.erro) setErro(r.erro);
        else setAceite(false);
      });
    } catch {
      setErro("Não foi possível ler a imagem. Tente outra foto.");
    } finally {
      setLendo(false);
    }
  }

  function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (arquivo) cadastrar(arquivo);
  }

  const ocupado = lendo || pendente;

  return (
    <section className="cartao mt-6 p-4 sm:p-6">
      <h2 className="subtitulo">Check-in pelo rosto</h2>
      {erro && (
        <p role="alert" className="aviso-erro mt-2">
          {erro}
        </p>
      )}
      {cadastrada ? (
        <div className="mt-2 flex flex-col gap-3 text-sm">
          <p>
            <span className="selo selo-ok">Ativo</span> Consentimento dado em {em}. A aluna pode fazer check-in no tablet da recepção.
          </p>
          <div>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => iniciar(() => revogarBiometriaAction(clienteId))}
              className="btn-perigo"
            >
              Revogar e apagar o cadastro do rosto
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-col gap-3 text-sm">
          <p className="texto-suave">
            Opcional. Quem não quiser faz o check-in com a professora, sem nenhuma diferença no atendimento.
          </p>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="caixa mt-0.5" />
            <span>
              A aluna autoriza o uso da imagem do rosto dela só para registrar a chegada nas aulas. O sistema guarda uma
              sequência de números calculada a partir do rosto (não guarda a foto para isso), e ela pode revogar a qualquer
              momento, o que apaga esse dado. Ao sair da clínica, o dado também é apagado.
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            {fotoUrl && (
              <button type="button" disabled={!aceite || ocupado} onClick={() => cadastrar(fotoUrl)} className="btn-primario">
                Usar a foto do cadastro
              </button>
            )}
            <label className={`${botao} ${!aceite || ocupado ? "pointer-events-none opacity-50" : ""}`}>
              Tirar uma foto agora
              <input type="file" accept="image/*" capture="user" disabled={!aceite || ocupado} onChange={escolher} className="sr-only" />
            </label>
          </div>
          {ocupado && <p className="texto-suave">Lendo o rosto…</p>}
        </div>
      )}
    </section>
  );
}

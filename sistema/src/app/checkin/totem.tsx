"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { carregarRosto, lerRosto } from "@/lib/rosto-navegador";
import { checkinPeloRostoAction, type RespostaTotem } from "./actions";

const INTERVALO_MS = 700;
const PAUSA_RESULTADO_MS = 6000;
/** Rosto precisa ocupar ao menos 18% da largura da imagem (pessoa perto do tablet). */
const TAMANHO_MIN = 0.18;

type Estado =
  | { tipo: "carregando" }
  | { tipo: "sem_camera" }
  | { tipo: "pronto"; longe: boolean }
  | { tipo: "resultado"; resposta: RespostaTotem };

const NOME_PLATAFORMA = { gympass: "Wellhub (Gympass)", totalpass: "TotalPass" } as const;

function Mensagem({ resposta }: { resposta: RespostaTotem }) {
  if (!resposta.ok) {
    return resposta.motivo === "nao_reconhecido" ? (
      <>
        <p className="text-3xl font-semibold">Não reconhecemos seu rosto</p>
        <p className="mt-3 text-lg text-fundo/80">Chegue um pouco mais perto, olhe para a câmera ou fale com a professora.</p>
      </>
    ) : (
      <>
        <p className="text-3xl font-semibold">Algo deu errado</p>
        <p className="mt-3 text-lg text-fundo/80">Fale com a professora para marcar sua presença.</p>
      </>
    );
  }
  const { r } = resposta;
  const onde = r.aula ? `na aula das ${r.aula.inicio}` : "de hoje";
  const plataforma = r.plataforma ? NOME_PLATAFORMA[r.plataforma] : null;
  return (
    <>
      <p className="text-4xl font-semibold">
        {r.repetido ? "Você já fez check-in" : `Olá, ${r.primeiroNome}!`}
      </p>
      <p className="mt-3 text-xl text-fundo/90">Presença {onde} confirmada.</p>
      {plataforma && r.plataformaStatus === "validado" && (
        <p className="mt-3 text-lg text-dourado-claro">Check-in no {plataforma} validado.</p>
      )}
      {plataforma && r.plataformaStatus === "aguardando_app" && (
        <p className="mt-3 text-lg text-dourado-claro">
          Falta o check-in no app do {plataforma}. Faça pelo celular: ele é validado sozinho.
        </p>
      )}
      {plataforma && r.plataformaStatus === "erro" && (
        <p className="mt-3 text-lg text-dourado-claro">Não deu para validar no {plataforma}. Avise a professora.</p>
      )}
    </>
  );
}

export function Totem() {
  const video = useRef<HTMLVideoElement>(null);
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const ocupado = useRef(false);

  useEffect(() => {
    let parar = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let trava: WakeLockSentinel | null = null;

    async function iniciar() {
      try {
        [stream] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 }, audio: false }),
          carregarRosto(),
        ]);
      } catch {
        if (!parar) setEstado({ tipo: "sem_camera" });
        return;
      }
      if (parar) return stream.getTracks().forEach((t) => t.stop());
      video.current!.srcObject = stream;
      await video.current!.play().catch(() => {});
      trava = await navigator.wakeLock?.request("screen").catch(() => null);
      setEstado({ tipo: "pronto", longe: false });
      ciclo();
    }

    async function ciclo() {
      if (parar) return;
      if (!ocupado.current && video.current && video.current.readyState >= 2) {
        ocupado.current = true;
        try {
          const leitura = await lerRosto(video.current);
          if (leitura && leitura.tamanho >= TAMANHO_MIN) {
            const resposta = await checkinPeloRostoAction(leitura.descritor);
            if (parar) return;
            setEstado({ tipo: "resultado", resposta });
            await new Promise((r) => setTimeout(r, PAUSA_RESULTADO_MS));
            setEstado({ tipo: "pronto", longe: false });
          } else {
            setEstado((e) => (e.tipo === "pronto" && e.longe !== !!leitura ? { tipo: "pronto", longe: !!leitura } : e));
          }
        } catch {
          // Falha pontual de leitura ou de rede: tenta de novo no próximo ciclo.
        } finally {
          ocupado.current = false;
        }
      }
      timer = setTimeout(ciclo, INTERVALO_MS);
    }

    iniciar();
    return () => {
      parar = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      trava?.release().catch(() => {});
    };
  }, []);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-escuro p-6 text-center text-fundo">
      <div className="flex items-center gap-3">
        <Image src="/logo-rtb-monograma.png" alt="" width={56} height={40} className="h-10 w-auto" />
        <p className="font-marca text-3xl">Rute Barcelos</p>
      </div>

      <div className="relative aspect-[4/3] w-full max-w-xl overflow-hidden rounded-3xl border-4 border-dourado/60 bg-black">
        {/* Espelhado: a aluna se vê como no espelho. */}
        <video ref={video} muted playsInline className="size-full -scale-x-100 object-cover" />
        {estado.tipo === "resultado" && (
          <div
            role="status"
            className={`absolute inset-0 flex flex-col items-center justify-center p-6 ${
              estado.resposta.ok ? "bg-escuro/90" : "bg-escuro/85"
            }`}
          >
            <Mensagem resposta={estado.resposta} />
          </div>
        )}
      </div>

      <div aria-live="polite" className="min-h-16 text-xl">
        {estado.tipo === "carregando" && <p>Preparando a câmera…</p>}
        {estado.tipo === "sem_camera" && (
          <p className="text-dourado-claro">
            Não foi possível abrir a câmera. Libere o acesso à câmera no navegador e recarregue a página.
          </p>
        )}
        {estado.tipo === "pronto" && (
          <p>{estado.longe ? "Chegue um pouco mais perto…" : "Olhe para a câmera para fazer seu check-in"}</p>
        )}
      </div>
      <p className="max-w-md text-sm text-fundo/60">
        Não usa o reconhecimento? Fale com a professora para marcar sua presença.
      </p>
    </main>
  );
}

"use client";

import { useEffect, useId, useRef, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

type Estado = "oculto" | "pronto" | "ios";

export function BotaoInstalar({ className }: { className: string }) {
  const [estado, setEstado] = useState<Estado>("oculto");
  const [aberto, setAberto] = useState(false);
  const painel = useId();
  const evento = useRef<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const instalado =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (instalado) return;

    const aoPerguntar = (e: Event) => {
      e.preventDefault();
      evento.current = e as BeforeInstallPromptEvent;
      setEstado("pronto");
    };
    const aoInstalar = () => {
      evento.current = null;
      setEstado("oculto");
    };
    window.addEventListener("beforeinstallprompt", aoPerguntar);
    window.addEventListener("appinstalled", aoInstalar);

    // iPad com iPadOS se apresenta como Mac com toque.
    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios) queueMicrotask(() => setEstado((atual) => (atual === "oculto" ? "ios" : atual)));

    return () => {
      window.removeEventListener("beforeinstallprompt", aoPerguntar);
      window.removeEventListener("appinstalled", aoInstalar);
    };
  }, []);

  if (estado === "oculto") return null;

  if (estado === "pronto") {
    return (
      <button
        type="button"
        className={className}
        onClick={async () => {
          const e = evento.current;
          if (!e) return;
          await e.prompt();
          await e.userChoice;
          evento.current = null;
          setEstado("oculto");
        }}
      >
        Instalar app
      </button>
    );
  }

  return (
    <div>
      <button
        type="button"
        className={className}
        aria-expanded={aberto}
        aria-controls={painel}
        onClick={() => setAberto((v) => !v)}
      >
        Instalar app
      </button>
      <p id={painel} hidden={!aberto} className="mt-2 text-sm">
        No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.
      </p>
    </div>
  );
}

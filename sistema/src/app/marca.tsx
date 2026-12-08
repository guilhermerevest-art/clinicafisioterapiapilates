import Image from "next/image";

// Logo do site institucional: monograma RTB, nome, profissão e CREFITO (COFFITO art. 48).
// Grande no login (empilhada no celular, lado a lado a partir de 640 px); pequena no cartão impresso.
export function Marca({ pequena = false }: { pequena?: boolean }) {
  const Nome = pequena ? "p" : "h1";
  return (
    <div
      className={
        pequena
          ? "flex items-center gap-3 text-dourado"
          : "flex flex-col items-center gap-5 text-center text-dourado sm:flex-row sm:gap-8 sm:text-left"
      }
    >
      <Image
        src="/logo-rtb-monograma.png"
        alt=""
        width={pequena ? 57 : 160}
        height={pequena ? 40 : 113}
        preload={!pequena}
        className={pequena ? "h-10 w-auto" : "h-auto w-28 sm:w-40"}
      />
      <div>
        <Nome className={`font-marca leading-tight ${pequena ? "text-lg" : "text-3xl sm:text-4xl"}`}>
          Rute Tavares Barcelos
        </Nome>
        <div className={`h-px bg-dourado/50 ${pequena ? "my-1.5" : "my-3"}`} />
        <p className={`font-light uppercase ${pequena ? "text-[10px] tracking-[0.25em]" : "text-xs tracking-[0.35em]"}`}>
          Fisioterapia &amp; Pilates
        </p>
        <p className={`uppercase ${pequena ? "mt-0.5 text-[10px] tracking-[0.2em]" : "mt-2 text-[11px] tracking-[0.3em]"}`}>
          CREFITO 399441-F
        </p>
      </div>
    </div>
  );
}

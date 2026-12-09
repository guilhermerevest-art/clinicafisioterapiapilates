"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BotaoInstalar } from "./botao-instalar";
import { sair } from "./sair";

type Icone = "inicio" | "clientes" | "pilates" | "agenda" | "financeiro" | "relatorios" | "usuarios";
type Item = { href: string; rotulo: string; icone: Icone };

const tracos: Record<Icone, React.ReactNode> = {
  inicio: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9v12h14V9" />
      <path d="M10 21v-6h4v6" />
    </>
  ),
  clientes: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
      <path d="M18 14.3c2 .8 3.5 2.8 3.5 5.7" />
    </>
  ),
  pilates: (
    <>
      <circle cx="12" cy="5" r="2.5" />
      <path d="M4 20c1.5-6 4.5-9.5 8-9.5s6.5 3.5 8 9.5" />
    </>
  ),
  agenda: (
    <>
      <rect x="3.5" y="5" width="17" height="16" rx="2" />
      <path d="M3.5 10h17" />
      <path d="M8 3v4M16 3v4" />
    </>
  ),
  financeiro: (
    <>
      <rect x="2.5" y="6" width="19" height="13" rx="2" />
      <circle cx="12" cy="12.5" r="2.5" />
      <path d="M6 9.5v6M18 9.5v6" />
    </>
  ),
  relatorios: (
    <>
      <path d="M4 20h16" />
      <path d="M7 16v-5M12 16V6M17 16v-8" />
    </>
  ),
  usuarios: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
};

function Simbolo({ icone }: { icone: Icone }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-[22px] shrink-0"
    >
      {tracos[icone]}
    </svg>
  );
}

const foco = "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-dourado/60";

function BotaoSair({ className }: { className: string }) {
  return (
    <form action={sair}>
      <button
        type="submit"
        className={`inline-flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm text-fundo/80 transition-colors hover:bg-white/10 hover:text-fundo motion-reduce:transition-none ${foco} ${className}`}
      >
        Sair
      </button>
    </form>
  );
}

// Barra superior + barra inferior fixa no celular; barra lateral a partir de md.
export function Menu({ itens, nome }: { itens: Item[]; nome: string }) {
  const caminho = usePathname();
  const ativo = (href: string) => (href === "/" ? caminho === "/" : caminho === href || caminho.startsWith(`${href}/`));

  const marca = (
    <div className="flex min-w-0 items-center gap-3">
      <Image src="/logo-rtb-monograma.png" alt="" width={45} height={32} className="h-8 w-auto shrink-0" />
      <div className="min-w-0">
        <p className="font-marca text-xl leading-tight">Rute Barcelos</p>
        <p className="truncate text-xs text-fundo/70">{nome}</p>
      </div>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-escuro px-4 py-1.5 text-fundo md:hidden print:hidden">
        {marca}
        <BotaoSair className="shrink-0" />
      </header>

      <aside className="print:hidden md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:gap-8 md:self-start md:overflow-y-auto md:bg-escuro md:p-4 md:text-fundo">
        <div className="hidden pt-2 md:block">{marca}</div>
        <nav
          aria-label="Menu principal"
          className="fixed inset-x-0 bottom-0 z-20 bg-escuro pb-[env(safe-area-inset-bottom)] md:static md:flex-1 md:bg-transparent md:pb-0"
        >
          <ul className="grid grid-flow-col auto-cols-fr md:flex md:flex-col md:gap-1">
            {itens.map((item) => {
              const atual = ativo(item.href);
              return (
                <li key={item.href} className="min-w-0">
                  <Link
                    href={item.href}
                    aria-current={atual ? "page" : undefined}
                    className={`flex min-h-14 flex-col items-center justify-center gap-1 px-0.5 ${itens.length > 5 ? "text-[10px]" : "text-[11px]"} leading-none transition-colors motion-reduce:transition-none md:min-h-11 md:flex-row md:justify-start md:gap-3 md:rounded-lg md:px-3 md:text-sm md:leading-normal md:hover:bg-white/10 ${foco} ${
                      atual ? "font-semibold text-dourado" : "text-fundo/70 hover:text-fundo"
                    }`}
                  >
                    <Simbolo icone={item.icone} />
                    <span className="max-w-full truncate">{item.rotulo}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="hidden md:block">
          <BotaoInstalar className="btn mb-1 w-full border border-fundo/20 text-fundo hover:bg-white/10" />
          <BotaoSair className="w-full" />
        </div>
      </aside>
    </>
  );
}

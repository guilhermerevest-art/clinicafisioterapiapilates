import type { Metadata } from "next";
import { Suspense } from "react";
import { exigirPermissao } from "@/auth";
import { Totem } from "./totem";

export const metadata: Metadata = { title: "Check-in" };

async function Conteudo() {
  await exigirPermissao("checkin:fazer");
  return <Totem />;
}

// Tela cheia para o tablet da recepção (fora do menu do sistema).
export default function Checkin() {
  return (
    <Suspense>
      <Conteudo />
    </Suspense>
  );
}

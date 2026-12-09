import { BotaoInstalar } from "./botao-instalar";

export default function Inicio() {
  return (
    <>
      <h1 className="titulo">Início</h1>
      <p className="texto-suave mt-2">Bem-vinda ao sistema da clínica.</p>
      <div className="mt-6 md:hidden">
        <BotaoInstalar className="btn-secundario" />
      </div>
    </>
  );
}

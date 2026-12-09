"use client";

import { useRef, useState, type ChangeEvent } from "react";

const LADO_MAX = 480;
const botao = "btn-secundario focus-within:ring-2 focus-within:ring-dourado-escuro focus-within:ring-offset-2 focus-within:ring-offset-fundo";

// Reduz no navegador (máx. 480 px, JPEG 0,8) e põe o resultado no input "foto" do formulário.
// O arquivo original da câmera nunca é enviado: os inputs visíveis não têm name.
export function CampoFoto({ atual }: { atual: string | null }) {
  const [previa, setPrevia] = useState(atual);
  const [remover, setRemover] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const foto = useRef<HTMLInputElement>(null);

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setErro(null);
    try {
      const img = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
      const escala = Math.min(1, LADO_MAX / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
      if (!blob) throw new Error("toBlob");
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "foto.jpg", { type: "image/jpeg" }));
      foto.current!.files = dt.files;
      setPrevia(URL.createObjectURL(blob));
      setRemover(false);
    } catch {
      setErro("Não foi possível ler a imagem. Tente outra foto.");
    }
  }

  function tirar() {
    foto.current!.files = new DataTransfer().files;
    setPrevia(null);
    setRemover(atual !== null);
  }

  return (
    <fieldset className="flex flex-col gap-2 text-sm">
      <legend className="font-medium text-tinta/80">Foto (opcional)</legend>
      <p className="texto-suave">Usada só para identificação na recepção.</p>
      {previa && (
        // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) ou foto privada; next/image não serve aqui
        <img src={previa} alt="Prévia da foto" width={96} height={96} className="size-24 rounded-full object-cover" />
      )}
      {erro && (
        <p role="alert" className="aviso-erro">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <label className={botao}>
          Tirar foto
          <input type="file" accept="image/*" capture="user" onChange={escolher} className="sr-only" />
        </label>
        <label className={botao}>
          Escolher da galeria
          <input type="file" accept="image/*" onChange={escolher} className="sr-only" />
        </label>
        {previa && (
          <button type="button" onClick={tirar} className={botao}>
            Remover foto
          </button>
        )}
      </div>
      <input ref={foto} type="file" name="foto" hidden />
      {remover && <input type="hidden" name="removerFoto" value="1" />}
    </fieldset>
  );
}

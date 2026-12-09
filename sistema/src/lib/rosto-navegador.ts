"use client";

// Reconhecimento facial no navegador (face-api). Só o descritor numérico (128 números) sai do
// aparelho; a imagem da câmera nunca é enviada nem gravada.

type FaceApi = typeof import("@vladmandic/face-api");

let carregando: Promise<FaceApi> | null = null;

export function carregarRosto(): Promise<FaceApi> {
  carregando ??= (async () => {
    const faceapi = await import("@vladmandic/face-api");
    const base = "/modelos-rosto";
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(base),
      faceapi.nets.faceLandmark68Net.loadFromUri(base),
      faceapi.nets.faceRecognitionNet.loadFromUri(base),
    ]);
    return faceapi;
  })().catch((e) => {
    carregando = null;
    throw e;
  });
  return carregando;
}

export type Leitura = { descritor: number[]; tamanho: number } | null;

/**
 * Descritor do rosto principal da imagem. `tamanho` é a largura do rosto em relação à imagem
 * (0 a 1): o tablet só aceita quem está perto o bastante.
 */
export async function lerRosto(entrada: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement): Promise<Leitura> {
  const faceapi = await carregarRosto();
  const r = await faceapi
    .detectSingleFace(entrada, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.6 }))
    .withFaceLandmarks()
    .withFaceDescriptor();
  if (!r) return null;
  const largura = entrada instanceof HTMLVideoElement ? entrada.videoWidth : entrada.width;
  return { descritor: Array.from(r.descriptor), tamanho: r.detection.box.width / largura };
}

// Copia os modelos do reconhecimento facial (face-api) para public/modelos-rosto.
// Roda antes do dev e do build; a pasta não vai para o git.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const origem = join(raiz, "node_modules/@vladmandic/face-api/model");
const destino = join(raiz, "public/modelos-rosto");
mkdirSync(destino, { recursive: true });
for (const m of ["tiny_face_detector_model", "face_landmark_68_model", "face_recognition_model"]) {
  for (const ext of ["-weights_manifest.json", ".bin"]) copyFileSync(join(origem, m + ext), join(destino, m + ext));
}

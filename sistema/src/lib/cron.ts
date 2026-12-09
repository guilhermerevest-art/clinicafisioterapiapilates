import { timingSafeEqual } from "node:crypto";

/** Rotas de cron (chamadas pelo crontab da VPS): exigem "Authorization: Bearer $CRON_SECRET". */
export function cronAutorizado(req: Request): boolean {
  const segredo = process.env.CRON_SECRET;
  const h = req.headers.get("authorization") ?? "";
  if (!segredo || segredo.length < 16 || !h.startsWith("Bearer ")) return false;
  const a = Buffer.from(h.slice(7));
  const b = Buffer.from(segredo);
  return a.length === b.length && timingSafeEqual(a, b);
}

import { usuarioAtual } from "@/auth";
import { db } from "@/db";
import { clienteDaProfessora, fotoDoCliente } from "@/lib/clientes";
import { pode } from "@/lib/permissoes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Mesmas regras da ficha do cliente, mas com códigos HTTP em vez de redirect (é pedida por <img>).
export async function GET(_req: Request, ctx: RouteContext<"/api/clientes/[id]/foto">) {
  const eu = await usuarioAtual();
  if (!eu) return new Response(null, { status: 401 });
  if (!pode(eu.papeis, "clientes:ver")) return new Response(null, { status: 403 });
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  // Professora só vê a foto das próprias alunas; 404 para não revelar que a cliente existe.
  if (!pode(eu.papeis, "clientes:editar") && !(await clienteDaProfessora(db, id, eu.id))) {
    return new Response(null, { status: 404 });
  }
  const f = await fotoDoCliente(db, id);
  if (!f) return new Response(null, { status: 404 });
  return new Response(f.bytes, {
    headers: {
      "Content-Type": f.tipo,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

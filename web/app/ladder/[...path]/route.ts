import { serveFromDocs } from "@/lib/devStatic";

// Dev-only: production serves /ladder/** from docs/ via Caddy (see lib/devStatic.ts).
export async function GET(_req: Request, ctx: RouteContext<"/ladder/[...path]">) {
  const { path } = await ctx.params;
  return serveFromDocs(["ladder", ...path.map(decodeURIComponent)].join("/"));
}

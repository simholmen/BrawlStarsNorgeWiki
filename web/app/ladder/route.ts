import { serveFromDocs } from "@/lib/devStatic";

// Dev-only, like [...path]/route.ts next to this one.
export function GET() {
  return serveFromDocs("ladder/index.html");
}

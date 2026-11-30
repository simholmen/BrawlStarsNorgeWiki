import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicOrigin } from "@/lib/origin";
import { safeNext } from "@/lib/safeNext";

// POST only (a form button), so a link or prefetch can't log anyone out. An optional `next` form
// field (same-site paths only) says where to go afterwards, e.g. back to /lobble/.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const form = await request.formData().catch(() => null);
  const next = safeNext(form?.get("next")?.toString(), "/wiki/");
  return NextResponse.redirect(new URL(next, publicOrigin(request)), 303);
}

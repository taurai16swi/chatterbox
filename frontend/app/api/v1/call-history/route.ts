import { NextResponse } from "next/server";
import { addProfilePhotoUrls } from "@/lib/supabase/profile-photos";
import { databaseErrorResponse, getAuthenticatedContext } from "@/lib/supabase/request";

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;
  const { data, error } = await auth.context.supabase.from("call_history")
    .select("id,call_id,user_id,peer_id,direction,media_kind,status,started_at,accepted_at,ended_at,duration_seconds")
    .eq("user_id", auth.context.user.id).order("started_at", { ascending: false }).limit(100);
  if (error) return databaseErrorResponse("We could not load your call history.");
  const peerIds = Array.from(new Set((data ?? []).map((item) => item.peer_id)));
  const { data: peers, error: peerError } = peerIds.length
    ? await auth.context.supabase.from("profiles").select("id,display_name,chatter_tag,avatar_path").in("id", peerIds)
    : { data: [], error: null };
  if (peerError) return databaseErrorResponse("We could not load call contacts.");
  const peersWithPhotos = await addProfilePhotoUrls(auth.context.supabase, (peers ?? []).map((peer) => ({
    user_id: peer.id, display_name: peer.display_name, chatter_tag: peer.chatter_tag, avatar_path: peer.avatar_path,
  })));
  const byId = new Map(peersWithPhotos.map((peer) => [peer.user_id, peer]));
  return NextResponse.json({ calls: (data ?? []).map((call) => ({ ...call, peer: byId.get(call.peer_id) ?? null })) });
}

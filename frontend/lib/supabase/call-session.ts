import type { CallSessionRow } from "./database.types";

// Network responses can arrive out of order. A delayed ringing snapshot must
// not undo an accepted/connected call or restore its original short timeout.
export function isStaleCallSession(
  current: Pick<CallSessionRow, "id" | "status"> | null,
  incoming: Pick<CallSessionRow, "id" | "status">,
): boolean {
  return current?.id === incoming.id && current.status === "accepted" && incoming.status === "ringing";
}

// A fast callee may answer before the caller's start request returns. Wait for
// that request to install the local call instead of treating it as orphaned.
export function isStartingOutgoingCall(
  currentCallId: string | null,
  startingConversationId: string | null,
  session: Pick<CallSessionRow, "caller_id" | "conversation_id" | "status">,
  currentUserId: string,
): boolean {
  return currentCallId === null && session.caller_id === currentUserId
    && session.conversation_id === startingConversationId
    && (session.status === "ringing" || session.status === "accepted");
}

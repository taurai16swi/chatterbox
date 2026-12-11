import { NextResponse } from "next/server";

export function kyleDatabaseError(error: { code?: string; message?: string } | null) {
  if (error?.code === "PGRST202" || error?.code === "PGRST205" || error?.code === "42P01" || error?.code === "42883") {
    return NextResponse.json(
      { error: "KYLE_NOT_READY", message: "Kyle's database setup is not finished yet. Apply the Kyle migration, then try again." },
      { status: 503 },
    );
  }
  return NextResponse.json(
    { error: "KYLE_DATABASE_ERROR", message: "Kyle could not save that right now. Please try again." },
    { status: 503 },
  );
}

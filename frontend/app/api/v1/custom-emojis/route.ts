import { NextResponse } from "next/server";
import {
  databaseErrorResponse,
  getAuthenticatedContext,
  readJsonBody,
} from "@/lib/supabase/request";

const emojiPathPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedImageTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function withImageUrl(
  supabaseUrl: string,
  emoji: { image_path: string },
) {
  const path = emoji.image_path.split("/").map(encodeURIComponent).join("/");
  return {
    ...emoji,
    image_url: `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/custom-emojis/${path}`,
  };
}

export async function GET() {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const { data, error } = await auth.context.supabase
    .from("custom_emojis")
    .select("id,owner_id,name,image_path,mime_type,file_size,created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return databaseErrorResponse("We could not load the custom emojis.");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return databaseErrorResponse("Custom emojis are not configured locally.");
  return NextResponse.json({ emojis: data.map((emoji) => withImageUrl(supabaseUrl, emoji)) });
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedContext();
  if (!auth.context) return auth.response;

  const body = await readJsonBody(request);
  const name = typeof body?.name === "string" ? body.name.trim().toLowerCase() : "";
  const imagePath = typeof body?.imagePath === "string" ? body.imagePath : "";
  const mimeType = typeof body?.mimeType === "string" ? body.mimeType : "";
  const fileSize = typeof body?.fileSize === "number" ? body.fileSize : 0;
  if (
    !/^[a-z0-9][a-z0-9_]{1,31}$/.test(name) ||
    !emojiPathPattern.test(imagePath) ||
    !imagePath.startsWith(`${auth.context.user.id}/`) ||
    !allowedImageTypes.has(mimeType) ||
    !Number.isInteger(fileSize) || fileSize < 1 || fileSize > 524288
  ) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "Choose a name and an image no larger than 512 KB." },
      { status: 400 },
    );
  }

  const fileName = imagePath.split("/").at(-1)!;
  const { data: objects, error: storageError } = await auth.context.supabase.storage
    .from("custom-emojis")
    .list(auth.context.user.id, { limit: 1, search: fileName });
  if (storageError || !objects.some((object) => object.name === fileName)) {
    return NextResponse.json(
      { error: "EMOJI_IMAGE_NOT_FOUND", message: "Upload the emoji image and try again." },
      { status: 400 },
    );
  }

  const { data, error } = await auth.context.supabase
    .from("custom_emojis")
    .insert({
      owner_id: auth.context.user.id,
      name,
      image_path: imagePath,
      mime_type: mimeType,
      file_size: fileSize,
    })
    .select("id,owner_id,name,image_path,mime_type,file_size,created_at")
    .single();

  if (error?.code === "23505") {
    return NextResponse.json(
      { error: "EMOJI_NAME_TAKEN", message: "You already have a custom emoji with that name." },
      { status: 409 },
    );
  }
  if (error || !data) return databaseErrorResponse("We could not save that custom emoji.");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return databaseErrorResponse("Custom emojis are not configured locally.");
  return NextResponse.json({ emoji: withImageUrl(supabaseUrl, data) }, { status: 201 });
}

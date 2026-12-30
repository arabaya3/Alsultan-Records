import "server-only";
import sharp from "sharp";
import { GET as publishedPhoto } from "@/app/p/[photoId]/[variant]/route";

/**
 * Share image for WhatsApp/Facebook previews: GET /og/{photoId} → a 1200×630 JPEG (≈100–200 KB).
 * WhatsApp skips og:images that are large (the 3200px display copy) or WebP, so link previews showed nothing.
 *
 * The bytes come from the /p route's own handler (display copy), so the publication check is the same one:
 * an unpublished photo or album gives 404 here too. Same cache rule as /p: the browser or crawler must ask
 * again before reusing it, and shared caches never store it.
 */
const SIZE = { width: 1200, height: 630 };

export async function GET(req: Request, ctx: { params: Promise<{ photoId: string }> }): Promise<Response> {
  const { photoId } = await ctx.params;
  const src = await publishedPhoto(new Request(req.url), { params: Promise.resolve({ photoId, variant: "display" }) });
  if (src.status !== 200) return src;
  try {
    const input = Buffer.from(await src.arrayBuffer());
    const jpeg = await sharp(input)
      .rotate()
      .resize({ ...SIZE, fit: "cover", position: sharp.strategy.attention })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
    return new Response(new Uint8Array(jpeg), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(jpeg.length),
        "Cache-Control": "private, no-cache",
        "CDN-Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

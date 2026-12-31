import "server-only";
import { renderSVG } from "uqr";

/** QR code as a standalone SVG (black on white, quiet zone included), generated on the server. ECC «M» survives a
 *  printed card that is a little worn or photographed at an angle. */
export function qrSvg(text: string): string {
  return renderSVG(text, { ecc: "M", border: 4, pixelSize: 10, blackColor: "#000", whiteColor: "#fff" });
}

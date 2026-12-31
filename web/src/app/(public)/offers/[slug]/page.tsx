import { notFound } from "next/navigation";

/**
 * The offers section is off the public site (owner, 2026-12-30). The offers stay in the database and in the admin;
 * every public offer page answers 404.
 */
export default function OfferPage() {
  notFound();
}

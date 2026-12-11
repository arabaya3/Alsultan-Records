/**
 * Grouping the faces of ONE album into people (pure, no I/O). It only ever sees the faces of a single album: the
 * caller loads them by album_id, so nothing is matched across albums.
 *
 * Thresholds are cosine similarities of SFace vectors. Two groups are joined only when the AVERAGE similarity of
 * all their cross pairs is high enough: joining on one strong pair (the first version) let a chain of look-alike
 * faces pull several people into one group, which is what happened to children in a real album.
 * Measured on a public benchmark set (7,490 faces: 1,680 people with 2–12 photos + 800 with one; docs/album-people.md):
 *   this version   → 13 wrong faces in 6,370 grouped; 1,575 people as one group, 27 split in two, 78 not grouped
 *   first version  → 50 wrong faces in 6,467 grouped; 1,593 people as one group, 2 split, 85 not grouped
 * and when every vector is pulled towards a common direction (a stand-in for faces the model separates badly):
 *   this version   → 45 wrong faces, no group with more than 2 people
 *   first version  → 4,904 wrong faces, one group holding 1,194 people
 * A wedding album is still harder than that set (small, turned, blurred faces, children).
 */
import { dot } from "./geometry";

/** Two free faces start / join a group. */
export const LINK_MIN = 0.55;
/** Two groups are one person: average similarity of every face of one with every face of the other. */
export const MERGE_MIN = 0.55;
/** A new face joins a person the album already has (average similarity with that person's faces). */
export const ASSIGN_MIN = 0.5;
/** A group needs this many appearances; a face seen once stays unassigned (its photo stays in «كل الصور»). */
export const MIN_GROUP = 2;

export type FreeFace = { id: string; photoId: string; e: Float32Array };
export type KnownPerson = { id: string; faces: { photoId: string; e: Float32Array }[] };
export type Grouping = { assign: { face: string; person: string }[]; groups: string[][] };

function sumOf(vectors: Float32Array[]): Float32Array {
  const c = new Float32Array(vectors[0].length);
  for (const v of vectors) for (let i = 0; i < c.length; i++) c[i] += v[i];
  return c;
}

function disjoint(a: Set<string>, b: Set<string>): boolean {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of small) if (large.has(x)) return false;
  return true;
}

/**
 * 1. A free face joins the existing person it resembles most on average (≥ ASSIGN_MIN), unless that person
 *    already appears in the same photo (two faces in one photo are two people).
 * 2. The rest are linked pair by pair, strongest first (≥ LINK_MIN). A link joins two groups only if they resemble
 *    each other on average (≥ MERGE_MIN) and share no photo.
 * 3. Groups that resemble each other on average (≥ MERGE_MIN) are merged, best pair first, until none is left.
 * Vectors are unit length, so the average similarity of two groups is dot(sum A, sum B) / (|A| · |B|).
 * Deterministic for a given input order; faces are processed in id order by the caller.
 */
export function groupFaces(faces: FreeFace[], known: KnownPerson[] = []): Grouping {
  const assign: Grouping["assign"] = [];
  const people = known
    .filter((p) => p.faces.length > 0)
    .map((p) => ({ id: p.id, sum: sumOf(p.faces.map((f) => f.e)), n: p.faces.length, photos: new Set(p.faces.map((f) => f.photoId)) }));

  const rest: FreeFace[] = [];
  for (const f of faces) {
    let best: (typeof people)[number] | null = null;
    let bestScore = ASSIGN_MIN;
    for (const p of people) {
      if (p.photos.has(f.photoId)) continue;
      const s = dot(f.e, p.sum) / p.n;
      if (s >= bestScore) {
        bestScore = s;
        best = p;
      }
    }
    if (best) {
      assign.push({ face: f.id, person: best.id });
      best.photos.add(f.photoId);
    } else rest.push(f);
  }

  const n = rest.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const size = new Array<number>(n).fill(1);
  const sums = rest.map((f) => Float32Array.from(f.e));
  const photos = rest.map((f) => new Set([f.photoId]));
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  /** Average similarity of two groups (roots). */
  const alike = (a: number, b: number): number => dot(sums[a], sums[b]) / (size[a] * size[b]);
  const union = (i: number, j: number): boolean => {
    const a = find(i), b = find(j);
    if (a === b || !disjoint(photos[a], photos[b]) || alike(a, b) < MERGE_MIN) return false;
    parent[b] = a;
    size[a] += size[b];
    for (let k = 0; k < sums[a].length; k++) sums[a][k] += sums[b][k];
    for (const x of photos[b]) photos[a].add(x);
    return true;
  };

  const edges: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const s = dot(rest[i].e, rest[j].e);
      if (s >= LINK_MIN) edges.push([s, i, j]);
    }
  }
  edges.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
  for (const [, i, j] of edges) union(i, j);

  for (;;) {
    // a lone face is not merged here: that is what step 2 decided
    const roots: number[] = [];
    for (let i = 0; i < n; i++) if (parent[i] === i && size[i] >= MIN_GROUP) roots.push(i);
    const candidates: [number, number, number][] = [];
    for (let a = 0; a < roots.length; a++) {
      for (let b = a + 1; b < roots.length; b++) {
        const s = alike(roots[a], roots[b]);
        if (s >= MERGE_MIN && disjoint(photos[roots[a]], photos[roots[b]])) candidates.push([s, roots[a], roots[b]]);
      }
    }
    if (!candidates.length) break;
    candidates.sort((x, y) => y[0] - x[0] || x[1] - y[1] || x[2] - y[2]);
    const touched = new Set<number>();
    let merged = 0;
    for (const [, a, b] of candidates) {
      if (touched.has(a) || touched.has(b)) continue;
      if (union(a, b)) {
        merged++;
        touched.add(a);
        touched.add(b);
      }
    }
    if (!merged) break;
  }

  const byRoot = new Map<number, string[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const list = byRoot.get(r);
    if (list) list.push(rest[i].id);
    else byRoot.set(r, [rest[i].id]);
  }
  return { assign, groups: [...byRoot.values()].filter((g) => g.length >= MIN_GROUP) };
}

export type CoverFace = { id: string; e: Float32Array; px: number };
/** Faces under this share of the group's largest face are not used as its cover. */
export const COVER_MIN_SHARE = 0.5;

/**
 * The face that represents a group: the one most like the rest of the group, among its larger faces. A blurred,
 * turned or half-hidden face resembles the others least, so it is not chosen even when it is the largest
 * (size × detector score, the earlier rule, could not tell). Ties go to the larger face, then the lower id.
 */
export function pickCover(faces: CoverFace[]): string | null {
  if (!faces.length) return null;
  const sum = sumOf(faces.map((f) => f.e));
  const floor = Math.max(...faces.map((f) => f.px)) * COVER_MIN_SHARE;
  let best: CoverFace | null = null;
  let bestScore = -Infinity;
  for (const f of faces) {
    if (f.px < floor) continue;
    // average similarity with the OTHER faces (the face itself, similarity 1, is taken out of the sum)
    const s = faces.length > 1 ? (dot(f.e, sum) - 1) / (faces.length - 1) : 1;
    if (s > bestScore + 1e-9 || (Math.abs(s - bestScore) <= 1e-9 && best && (f.px > best.px || (f.px === best.px && f.id < best.id)))) {
      best = f;
      bestScore = s;
    }
  }
  return best?.id ?? null;
}

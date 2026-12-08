/**
 * Grouping the faces of ONE album into people (pure, no I/O). It only ever sees the faces of a single album: the
 * caller loads them by album_id, so nothing is matched across albums.
 *
 * Thresholds are cosine similarities of SFace vectors, measured on a public benchmark set (852 faces, 60 people with
 * 8–12 photos each + 200 people with one photo; docs/album-people.md):
 *   two faces ≥ 0.55  → different people in 3 of 1,000,000 pairs; same person found in 89 % of pairs
 *   grouping result   → 60 of 60 people found as one group each, 1 wrong face in 652, the 200 single faces left alone
 * A wedding album is harder than that set (small, turned, blurred faces), which is why every group is a draft until
 * the studio reviews it.
 */
import { dot, normalize } from "./geometry";

/** Two free faces start / join a group. */
export const LINK_MIN = 0.55;
/** Two groups are one person (similarity of their average vectors). */
export const MERGE_MIN = 0.55;
/** A new face joins a person the album already has. */
export const ASSIGN_MIN = 0.5;
/** A group needs this many appearances; a face seen once stays unassigned (its photo stays in «كل الصور»). */
export const MIN_GROUP = 2;

export type FreeFace = { id: string; photoId: string; e: Float32Array };
export type KnownPerson = { id: string; faces: { photoId: string; e: Float32Array }[] };
export type Grouping = { assign: { face: string; person: string }[]; groups: string[][] };

function centroid(vectors: Float32Array[]): Float32Array {
  const c = new Float32Array(vectors[0].length);
  for (const v of vectors) for (let i = 0; i < c.length; i++) c[i] += v[i];
  return normalize(c);
}

function disjoint(a: Set<string>, b: Set<string>): boolean {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of small) if (large.has(x)) return false;
  return true;
}

/**
 * 1. A free face joins the existing person whose average vector is closest (≥ ASSIGN_MIN), unless that person
 *    already appears in the same photo (two faces in one photo are two people).
 * 2. The rest are linked pair by pair, strongest first (≥ LINK_MIN), never joining two faces of one photo.
 * 3. Groups whose average vectors agree (≥ MERGE_MIN) are merged, best pair first, until none is left.
 * Deterministic for a given input order; faces are processed in id order by the caller.
 */
export function groupFaces(faces: FreeFace[], known: KnownPerson[] = []): Grouping {
  const assign: Grouping["assign"] = [];
  const people = known
    .filter((p) => p.faces.length > 0)
    .map((p) => ({ id: p.id, c: centroid(p.faces.map((f) => f.e)), photos: new Set(p.faces.map((f) => f.photoId)) }));

  const rest: FreeFace[] = [];
  for (const f of faces) {
    let best: (typeof people)[number] | null = null;
    let bestScore = ASSIGN_MIN;
    for (const p of people) {
      if (p.photos.has(f.photoId)) continue;
      const s = dot(f.e, p.c);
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
  const photos = rest.map((f) => new Set([f.photoId]));
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const union = (i: number, j: number): boolean => {
    const a = find(i), b = find(j);
    if (a === b || !disjoint(photos[a], photos[b])) return false;
    parent[b] = a;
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
    const members = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const r = find(i);
      const list = members.get(r);
      if (list) list.push(i);
      else members.set(r, [i]);
    }
    // a lone face is not merged by its single vector here: that is what step 2 decided
    const roots = [...members.keys()].filter((r) => members.get(r)!.length >= MIN_GROUP);
    const cents = roots.map((r) => centroid(members.get(r)!.map((i) => rest[i].e)));
    const candidates: [number, number, number][] = [];
    for (let a = 0; a < roots.length; a++) {
      for (let b = a + 1; b < roots.length; b++) {
        const s = dot(cents[a], cents[b]);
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

import { describe, expect, it } from "vitest";
import { groupFaces, pickCover, type FreeFace, type KnownPerson } from "./cluster";
import { EMBEDDING_DIM, dot, normalize } from "./geometry";

// Synthetic vectors only (no real faces): a "person" is a random direction, an appearance is that direction plus noise.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
function gaussian(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
}
function identity(seed: number): Float32Array {
  const r = rng(seed);
  return normalize(Float32Array.from({ length: EMBEDDING_DIM }, () => gaussian(r)));
}
/** noise 0.05 per dimension → similarity to the identity ≈ 0.87; 0.12 → ≈ 0.59 (an unclear face). */
function appearance(base: Float32Array, seed: number, noise = 0.05): Float32Array {
  const r = rng(seed);
  return normalize(base.map((v) => v + gaussian(r) * noise));
}
const face = (id: string, photoId: string, e: Float32Array): FreeFace => ({ id, photoId, e });

describe("groupFaces", () => {
  const A = identity(1), B = identity(2), C = identity(3);

  it("one person in several photos becomes one group", () => {
    const faces = [1, 2, 3, 4, 5].map((n) => face(`a${n}`, `p${n}`, appearance(A, 100 + n)));
    const g = groupFaces(faces);
    expect(g.assign).toEqual([]);
    expect(g.groups).toHaveLength(1);
    expect([...g.groups[0]].sort()).toEqual(["a1", "a2", "a3", "a4", "a5"]);
  });

  it("several people in one photo stay separate people, and the photo belongs to each of them", () => {
    const faces = [
      face("a1", "group", appearance(A, 11)), face("b1", "group", appearance(B, 12)), face("c1", "group", appearance(C, 13)),
      face("a2", "p2", appearance(A, 14)), face("b2", "p3", appearance(B, 15)), face("c2", "p4", appearance(C, 16)),
    ];
    const groups = groupFaces(faces).groups.map((x) => [...x].sort()).sort((x, y) => x[0].localeCompare(y[0]));
    expect(groups).toEqual([["a1", "a2"], ["b1", "b2"], ["c1", "c2"]]);
  });

  it("never puts two faces of the same photo in one group, even when they look alike", () => {
    const twinA = appearance(A, 21), twinB = appearance(A, 22);
    expect(dot(twinA, twinB)).toBeGreaterThan(0.55);
    const g = groupFaces([face("t1", "same", twinA), face("t2", "same", twinB), face("a3", "p3", appearance(A, 23))]);
    for (const group of g.groups) expect(group.includes("t1") && group.includes("t2")).toBe(false);
  });

  it("a face seen once, and an unclear face, stay unassigned", () => {
    const blurry = appearance(A, 31, 0.3);
    expect(dot(blurry, A)).toBeLessThan(0.45);
    const g = groupFaces([face("a1", "p1", appearance(A, 32)), face("a2", "p2", appearance(A, 33)), face("solo", "p3", appearance(B, 34)), face("blur", "p4", blurry)]);
    expect(g.groups).toHaveLength(1);
    expect(g.groups[0]).not.toContain("solo");
    expect(g.groups[0]).not.toContain("blur");
  });

  it("new photos join the people the album already has, and only strangers form new groups", () => {
    const known: KnownPerson[] = [{ id: "person-a", faces: [1, 2, 3].map((n) => ({ photoId: `old${n}`, e: appearance(A, 40 + n) })) }];
    const g = groupFaces([face("a9", "new1", appearance(A, 49)), face("b1", "new1", appearance(B, 50)), face("b2", "new2", appearance(B, 51))], known);
    expect(g.assign).toEqual([{ face: "a9", person: "person-a" }]);
    expect(g.groups.map((x) => [...x].sort())).toEqual([["b1", "b2"]]);
  });

  it("does not add a second appearance of a person to a photo they are already in", () => {
    const known: KnownPerson[] = [{ id: "person-a", faces: [{ photoId: "p1", e: appearance(A, 61) }, { photoId: "p2", e: appearance(A, 62) }] }];
    const g = groupFaces([face("again", "p1", appearance(A, 63))], known);
    expect(g.assign).toEqual([]);
  });

  it("merges two fragments of one person through their average, and is repeatable", () => {
    // two tight clusters around slightly different views of the same person
    const v1 = appearance(A, 71, 0.06), v2 = appearance(A, 72, 0.06);
    const faces = [
      ...[1, 2, 3].map((n) => face(`x${n}`, `px${n}`, appearance(v1, 80 + n, 0.03))),
      ...[1, 2, 3].map((n) => face(`y${n}`, `py${n}`, appearance(v2, 90 + n, 0.03))),
    ];
    const first = groupFaces(faces);
    expect(first.groups).toHaveLength(1);
    expect(first.groups[0]).toHaveLength(6);
    expect(groupFaces(faces)).toEqual(first);
  });

  it("returns nothing for an album without faces", () => {
    expect(groupFaces([])).toEqual({ assign: [], groups: [] });
  });
});

describe("groupFaces: look-alike chains", () => {
  it("a face that resembles two people does not pull them into one group", () => {
    const A = identity(11), B = identity(12);
    const between = normalize(A.map((v, i) => v + B[i])); // ≈ 0.7 similar to each of them
    const faces: FreeFace[] = [
      ...[1, 2, 3, 4].map((k) => face(`a${k}`, `pa${k}`, appearance(A, 100 + k))),
      ...[1, 2, 3, 4].map((k) => face(`b${k}`, `pb${k}`, appearance(B, 200 + k))),
      face("x", "px", between),
    ];
    expect(dot(faces[0].e, between)).toBeGreaterThan(0.55);
    expect(dot(faces[4].e, between)).toBeGreaterThan(0.55);
    const g = groupFaces(faces);
    const withA = g.groups.find((x) => x.includes("a1"))!;
    const withB = g.groups.find((x) => x.includes("b1"))!;
    expect(withA).not.toBe(withB);
    expect(withA.filter((id) => id.startsWith("a"))).toHaveLength(4);
    expect(withB.filter((id) => id.startsWith("b"))).toHaveLength(4);
    expect(withA.some((id) => id.startsWith("b"))).toBe(false);
  });

  it("a face joins a known person by its average similarity, not by one close face", () => {
    const A = identity(21), B = identity(22);
    const between = normalize(A.map((v, i) => v + B[i] * 0.6));
    const known: KnownPerson[] = [{ id: "P", faces: [{ photoId: "k1", e: appearance(B, 1) }, { photoId: "k2", e: appearance(B, 2) }, { photoId: "k3", e: between }] }];
    const g = groupFaces([face("f", "pf", appearance(A, 3))], known);
    expect(g.assign).toEqual([]);
  });
});

describe("pickCover", () => {
  const A = identity(31);
  it("prefers the face most like the rest of the group over a larger unclear one", () => {
    const faces = [
      { id: "big-unclear", e: appearance(A, 1, 0.2), px: 300 },
      { id: "clear-1", e: appearance(A, 2), px: 200 },
      { id: "clear-2", e: appearance(A, 3), px: 180 },
      { id: "clear-3", e: appearance(A, 4), px: 190 },
    ];
    expect(pickCover(faces)).not.toBe("big-unclear");
  });
  it("never picks a tiny face, and handles one face or none", () => {
    const tiny = { id: "tiny", e: A, px: 40 };
    const faces = [tiny, { id: "n1", e: appearance(A, 5, 0.08), px: 200 }, { id: "n2", e: appearance(A, 6, 0.08), px: 210 }];
    expect(pickCover(faces)).not.toBe("tiny");
    expect(pickCover([tiny])).toBe("tiny");
    expect(pickCover([])).toBeNull();
  });
});

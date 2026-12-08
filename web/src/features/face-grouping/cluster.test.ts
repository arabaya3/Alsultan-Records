import { describe, expect, it } from "vitest";
import { groupFaces, type FreeFace, type KnownPerson } from "./cluster";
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

import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import { bodyMeshes } from "../mechanisms/body-meshes";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";
import { factsOfBodies, factsOfMeshes } from "./contact-pieces";
import type { ShapeFacts } from "./physics-types";

const HERE: Simulation.LinkShape = { frame: OWN_FRAME };
const near = (numbers: readonly number[], digits = 9): unknown[] => numbers.map(number => expect.closeTo(number, digits));

const rod = (radius: number, height: number, rounding?: number): Simulation.RevolvedBody => ({ type: "revolved", profile: [[0, 0], [radius, 0], [radius, height], [0, height]], ...(rounding === undefined ? {} : { rounding }) });

const slab = (extra: Partial<Simulation.ExtrudedBody> = {}): Simulation.ExtrudedBody => ({ type: "extruded", outline: [[0, 0], [0.4, 0], [0.4, 0.2], [0, 0.2]], depth: 0.1, ...extra });

const kindsOf = ({ pieces }: ShapeFacts): string[] => pieces.map(({ form }) => form.kind);

const boxMesh = (size: number): Base.IndexedMesh => base.mesh.convexHull({ points: [0, size].flatMap(x => [0, size].flatMap(y => [0, size].map((z): Base.Point3 => [x, y, z]))) });

describe("the pieces that touch", () => {
    it.each<[string, Simulation.ShapeBody, string]>([
        ["a rod", rod(0.1, 0.5), "cylinder"], ["a rod with a small rounding", rod(0.1, 0.5, 0.005), "cylinder"], ["a rod with round ends", rod(0.1, 0.5, 0.1), "capsule"], ["a ball", rod(0.1, 0.2, 0.1), "ball"],
        ["a rod rounded halfway", rod(0.1, 0.5, 0.05), "hull"], ["a cone", { type: "revolved", profile: [[0, 0], [0.1, 0], [0, 0.3]] }, "hull"],
        ["a pipe", { type: "revolved", profile: [[0.05, 0], [0.1, 0], [0.1, 0.5], [0.05, 0.5]] }, "hull"],
        ["a slab", slab(), "box"], ["a slab with a small rounding", slab({ rounding: 0.005, cornerRadius: 0.005 }), "box"], ["a slab with a large corner", slab({ cornerRadius: 0.05 }), "hull"],
        ["a tapered slab", slab({ scales: [[0, 1], [1, 0.5]] }), "hull"], ["a twisted slab", slab({ twist: 45 }), "hull"],
        ["a slanted slab", slab({ outline: [[0, 0], [0.4, 0], [0.5, 0.2], [0.1, 0.2]] }), "hull"], ["a disc rounder than it is high", rod(0.1, 0.05, 0.1), "hull"],
        ["a triangle", { type: "extruded", outline: [[0, 0], [1, 0], [0, 1]], depth: 0.1 }, "hull"],
    ])("makes %s as simple as it is", (_, body, kind) => {
        const facts = factsOfBodies([body], HERE);

        expect(kindsOf(facts)).toStrictEqual([kind]);
    });

    it("stands a round one where its body stands, moved, turned and scaled", () => {
        const body = { ...rod(0.1, 0.5, 0.1), frames: [{ origin: [1, 0, 0], normal: [1, 0, 0], direction: [0, 1, 0] }] } satisfies Simulation.ShapeBody;

        const { pieces } = factsOfBodies([body], { frame: { origin: [0, 5, 0], normal: [0, 0, 1], direction: [1, 0, 0] }, scale: 2 });

        expect(pieces.map(({ form }) => form)).toStrictEqual([{ kind: "capsule", ends: [near([2.2, 5, 0]), near([2.8, 5, 0])], radius: 0.2 }]);
    });

    it("turns a mirrored one over, its weight as well", () => {
        const body = slab({ frames: [{ origin: [0, 1, 0], normal: [0, 0, 1], direction: [1, 0, 0] }] });

        const { pieces: [piece], weighed } = factsOfBodies([body], { ...HERE, mirrored: true });

        expect(piece!.form).toMatchObject({ kind: "box", center: near([0.2, -1.1, 0.05]) });
        expect(weighed.center).toStrictEqual(near([0.2, -1.1, 0.05]));
        expect(weighed.mass).toBeCloseTo(0.4 * 0.2 * 0.1, 9);
    });

    it("makes a piece of every body at every place it stands", () => {
        const twice = { ...rod(0.1, 0.5), frames: [OWN_FRAME, { ...OWN_FRAME, origin: [0, 0, 1] }] } satisfies Simulation.ShapeBody;

        const { pieces, weighed } = factsOfBodies([twice, slab()], HERE);

        expect(pieces.map(({ form }) => form.kind)).toStrictEqual(["cylinder", "cylinder", "box"]);
        expect(weighed.mass).toBeCloseTo(2 * Math.PI * 0.01 * 0.5 + 0.008, 3);
    });

    it("wraps all meshes of a file as one, and weighs each", () => {
        const far = base.mesh.transformMesh({ mesh: boxMesh(0.1), transformation: base.transforms.translationXYZ({ translation: [1, 0, 0] }) });

        const facts = factsOfMeshes([boxMesh(0.1), far], HERE);

        expect(kindsOf(facts)).toStrictEqual(["box"]);
        expect(facts.weighed.mass).toBeCloseTo(0.002, 9);
        expect(facts.weighed.center).toStrictEqual(near([0.55, 0.05, 0.05]));
    });

    it("sees no box where one of eight corners is pushed in", () => {
        const corners = [0, 1].flatMap(x => [0, 1].flatMap(y => [0, 1].map((z): Base.Point3 => (x + y + z === 3 ? [0.8, 0.8, 0.8] : [x, y, z]))));

        const facts = factsOfMeshes([base.mesh.convexHull({ points: corners })], HERE);

        expect(facts.pieces.map(({ form }) => (form.kind === "hull" ? form.corners.length : form.kind))).toStrictEqual([8]);
    });

    it("weighs an open mesh as if it were wrapped", () => {
        const { positions, indices } = boxMesh(0.2);

        const { weighed } = factsOfMeshes([{ positions, indices: [...indices].slice(3) }], HERE);

        expect(weighed.mass).toBeCloseTo(0.008, 9);
    });

    it("should weigh an open round mesh by the few corners it touches with", () => {
        // Arrange
        const ball = { type: "revolved", profile: [[0, 0], [0.1, 0], [0.1, 0.2], [0, 0.2]], rounding: 0.1, segments: 64 } satisfies Simulation.ShapeBody;
        const [{ positions, indices }] = bodyMeshes([ball]) as [Base.IndexedMesh];
        const open = { positions, indices: [...indices].slice(3) };

        // Act
        const { weighed, pieces: [piece] } = factsOfMeshes([open], HERE);

        // Assert
        expect(weighed.mass).toBeCloseTo(base.mesh.massProperties({ mesh: piece!.mesh }).mass, 12);
    });

    it("keeps a round mesh to few corners", () => {
        const ball = { type: "revolved", profile: [[0, 0], [0.1, 0], [0.1, 0.2], [0, 0.2]], rounding: 0.07, segments: 64 } satisfies Simulation.ShapeBody;

        const { pieces: [piece] } = factsOfBodies([ball], HERE);

        expect(piece!.form.kind === "hull" ? piece!.form.corners.length : 0).toBeGreaterThan(30);
        expect(piece!.form.kind === "hull" ? piece!.form.corners.length : 99).toBeLessThanOrEqual(64);
    });

    it("should make no piece of a flat mesh, and weigh it as nothing", () => {
        // Arrange
        const sheet: Base.IndexedMesh = { positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], indices: [0, 1, 2, 0, 2, 3] };

        // Act
        const [drawn, fromFile] = [factsOfBodies([{ type: "mesh", mesh: sheet }], HERE), factsOfMeshes([sheet], HERE)];

        // Assert
        expect([drawn, fromFile].map(({ pieces, weighed }) => [pieces, weighed.mass])).toStrictEqual([[[], 0], [[], 0]]);
    });
});

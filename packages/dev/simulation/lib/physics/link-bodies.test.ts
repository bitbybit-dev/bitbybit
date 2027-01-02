import type { Base } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt } from "../__test__/mechanisms";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { compiledSound } from "../mechanisms/compile";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";
import { linkBodies } from "./link-bodies";
import type { LinkBody } from "./physics-types";
import { KnownShapes } from "./shape-facts";

const WATER = 1000;
const SIDE = 0.2;
const near = (numbers: readonly number[], digits = 9): unknown[] => numbers.map(number => expect.closeTo(number, digits));

const cube = (side: number): Simulation.ShapeBody => ({ type: "extruded", outline: [[0, 0], [side, 0], [side, side], [0, side]], depth: side });

const INERTIA: Base.InertiaTensor = { xx: 1, yy: 2, zz: 2.5, xy: 0, xz: 0, yz: 0 };

const bodyOf = (link: Omit<Simulation.MechanismLink, "name">, unit?: Base.unitOfLengthEnum, perMeter = 1, files?: Simulation.ShapeFiles): LinkBody => {
    const mechanism: Simulation.Mechanism = { ...(unit === undefined ? {} : { unit }), joints: [{ name: "hinge", type: "revolute", child: "box", frame: frameAt([0, 0, 0]) }], links: [{ name: "box", ...link }] };
    const shapes = new KnownShapes(files);
    return linkBodies(mechanism, compiledSound(mechanism), shape => shapes.of(shape), WATER, perMeter).find(({ link: name }) => name === "box")!;
};

describe("what a link weighs", () => {
    it("takes weight, center and inertia of its shape, filled with the density", () => {
        const body = bodyOf({ shape: { bodies: [cube(SIDE)], frame: OWN_FRAME } });

        expect(body).toMatchObject({ isEstimated: true, lacksWeight: false, lacksTouch: false, center: near([0.1, 0.1, 0.1]), mass: expect.closeTo(8, 9) as number });
        expect(body.inertia.xx).toBeCloseTo(8 * SIDE ** 2 / 6, 9);
    });

    it("weighs the same in millimeters", () => {
        const body = bodyOf({ shape: { bodies: [cube(1000 * SIDE)], frame: OWN_FRAME } }, undefined, 1000);

        expect(body.mass).toBeCloseTo(8, 9);
        expect(body.inertia.xx / 1000 ** 2).toBeCloseTo(8 * SIDE ** 2 / 6, 9);
    });

    it("keeps a weight that is given, spread as its shape is, around the center that is given", () => {
        const body = bodyOf({ mass: 4, center: [0.5, 0, 0], shape: { bodies: [cube(SIDE)], frame: OWN_FRAME } });

        expect(body).toMatchObject({ isEstimated: false, mass: 4, center: [0.5, 0, 0] });
        expect(body.inertia.xx).toBeCloseTo(4 * SIDE ** 2 / 6, 9);
    });

    it("keeps an inertia that is given", () => {
        const body = bodyOf({ mass: 4, center: [0, 0, 0], inertia: INERTIA });

        expect(body.inertia).toStrictEqual(INERTIA);
    });

    it("counts a weight without any shape as a ball of its size", () => {
        const body = bodyOf({ mass: 4, center: [0, 0, 0] });

        const radius = Math.cbrt(4 / WATER / (4 / 3 * Math.PI));
        expect(body.inertia).toStrictEqual({ xx: expect.closeTo(0.4 * 4 * radius ** 2, 9) as number, yy: expect.closeTo(0.4 * 4 * radius ** 2, 9) as number, zz: expect.closeTo(0.4 * 4 * radius ** 2, 9) as number, xy: 0, xz: 0, yz: 0 });
    });

    it("keeps next to no weight where nothing is said and nothing is drawn, or it is said to weigh nothing", () => {
        const [bare, nothing] = [bodyOf({}), bodyOf({ mass: 0, center: [1, 0, 0] })];

        expect([bare.mass, nothing.mass]).toStrictEqual([0.01, 0.01]);
        expect([bare.isEstimated, nothing.isEstimated]).toStrictEqual([true, false]);
        expect(nothing.center).toStrictEqual([1, 0, 0]);
    });

    it("weighs what is fastened on as well, and lets it touch", () => {
        const on = { name: "box", bodies: [cube(SIDE)], frame: { ...OWN_FRAME, origin: [0, 0, 1] as Base.Point3 } };

        const body = bodyOf({ shape: { bodies: [cube(SIDE)], frame: OWN_FRAME }, addOns: [on] });

        expect(body.mass).toBeCloseTo(16, 9);
        expect(body.pieces).toHaveLength(2);
    });

    it("touches by its own contact shapes alone when it has some, and weighs by what is seen", () => {
        const body = bodyOf({ friction: 0.3, shape: { bodies: [cube(SIDE)], frame: OWN_FRAME }, contact: [{ bodies: [cube(1), cube(2)], frame: OWN_FRAME }] });

        expect(body.mass).toBeCloseTo(8, 9);
        expect(body).toMatchObject({ friction: 0.3 });
        expect(body.pieces).toHaveLength(2);
    });

    it("should count a body that stands nowhere as no shape, for its weight as for what it touches with", () => {
        // Arrange
        const nowhere: Simulation.LinkShape = { bodies: [{ ...cube(SIDE), frames: [] }], frame: OWN_FRAME };

        // Act
        const [drawn, nothing, touching, fixed] = [bodyOf({ shape: nowhere }), bodyOf({}), bodyOf({ shape: { bodies: [cube(SIDE)], frame: OWN_FRAME }, contact: [nowhere] }), bodyOf({ shape: nowhere, mass: 3, center: [0, 0, 0] })];

        // Assert
        expect(drawn).toStrictEqual(nothing);
        expect(touching).toMatchObject({ mass: expect.closeTo(8, 9) as number, pieces: [] });
        expect(fixed).toStrictEqual(bodyOf({ mass: 3, center: [0, 0, 0] }));
    });

    it("gives a hidden link next to no weight and nothing to touch, whatever shape it has", () => {
        const body = bodyOf({ hidden: true, shape: { bodies: [cube(SIDE)], frame: OWN_FRAME } });

        expect(body).toMatchObject({ mass: 0.01, pieces: [], lacksWeight: false, lacksTouch: false });
    });

    it("says when the file that is seen is missing, though the link touches by shapes of its own", () => {
        const body = bodyOf({ shape: { file: "nowhere.glb", frame: OWN_FRAME }, contact: [{ bodies: [cube(SIDE)], frame: OWN_FRAME }] }, undefined, 1, { meshesOf: () => undefined, arrived: () => Promise.resolve() });

        expect(body).toMatchObject({ lacksWeight: true, lacksTouch: false });
        expect(body.pieces).toHaveLength(1);
    });

    it("says when a file is missing, and still weighs", () => {
        const body = bodyOf({ shape: { file: "nowhere.glb", frame: OWN_FRAME } }, undefined, 1, { meshesOf: () => undefined, arrived: () => Promise.resolve() });

        expect(body).toMatchObject({ lacksWeight: true, lacksTouch: true, isEstimated: true, pieces: [] });
        expect(body.mass).toBeGreaterThan(0);
    });

    it("should need no file for a weight that is given in full, only for what it touches with", () => {
        // Arrange
        const files: Simulation.ShapeFiles = { meshesOf: () => undefined, arrived: () => Promise.resolve() };

        // Act
        const body = bodyOf({ mass: 4, center: [0, 0, 0], inertia: INERTIA, shape: { file: "nowhere.glb", frame: OWN_FRAME } }, undefined, 1, files);

        // Assert
        expect(body).toMatchObject({ lacksWeight: false, lacksTouch: true });
    });
});

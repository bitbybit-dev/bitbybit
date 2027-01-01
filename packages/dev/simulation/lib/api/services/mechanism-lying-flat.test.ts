import type { Base, InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { frameAt } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { base } from "../../kinematics/geometry";
import type { Simulation } from "../inputs/simulation-inputs";
import { SimulationService } from "../simulation-service";

const { mechanisms, motion } = new SimulationService();

const [CRANK, BAR] = [20, 60];

const PARALLEL = mechanisms.create({
    joints: [
        mechanisms.joint({ name: "crank", child: "left", frame: frameAt([0, 0, 0]), angle: 90 }),
        mechanisms.joint({ name: "coupler", parent: "left", child: "top", frame: frameAt([0, CRANK, 0]), passive: true }),
        mechanisms.joint({ name: "rocker", child: "right", frame: frameAt([BAR, 0, 0]), angle: 90, passive: true }),
        mechanisms.joint({ name: "last", parent: "top", child: "right", frame: frameAt([BAR, CRANK, 0]), closesLoop: true }),
    ],
    connectors: [mechanisms.connector({ name: "pin", link: "left", frame: frameAt([0, CRANK, 0]) })],
});

const START = [90, 0, 90];
const ROUNDING = 1e-12;

const pinAt = (angle: number): Base.Point3 => {
    const turned = base.math.degToRad({ number: angle });
    return [CRANK * Math.cos(turned), CRANK * Math.sin(turned), 0];
};

const byValue = (angle: number): Simulation.MechanismTarget => mechanisms.valueTarget({ joint: "crank", value: angle });
const byPoint = (angle: number): Simulation.MechanismTarget => mechanisms.pointTarget({ connector: "pin", point: pinAt(angle) });

const followed = (angles: readonly number[], targetAt: (angle: number) => Simulation.MechanismTarget, isToldBefore = true): number[] => {
    let [before, values] = [START, START];
    angles.forEach(angle => {
        const found = mechanisms.reach({ mechanism: PARALLEL, targets: [targetAt(angle)], values, ...(isToldBefore ? { before } : {}) });
        const hasMoved = found.values.some((value, at) => Math.abs(value - values[at]!) > 1e-3);
        [before, values] = [hasMoved ? values : before, found.values];
    });
    return values;
};

const parallelAt = (angle: number): unknown[] => [angle, 90 - angle, angle].map(value => expect.closeTo(value, 4));

const WHOLE_WAY = [120, 160, 178, 180, 180, 180, 182, 200, 240, 300, 340, 358, 360, 362, 400];

describe("a linkage that lies flat on its way", () => {
    it.each([["its crank's angle", byValue], ["the place of its pin", byPoint]])("should go on the way it was going when it is followed by %s", (_, targetAt) => {
        // Act
        const values = followed(WHOLE_WAY, targetAt);

        // Assert
        expect(values).toEqual(parallelAt(400));
    });

    it.each([["its crank's angle", byValue], ["the place of its pin", byPoint]])("may fold over from where it lies flat when it is followed by %s and not told where it came from", (_, targetAt) => {
        // Act
        const [crank, , rocker] = followed([120, 160, 178, 180, 182, 200, 240], targetAt, false);

        // Assert
        expect(crank).toBeCloseTo(240, 4);
        expect(Math.abs(rocker! - 240)).toBeGreaterThan(30);
    });

    it("should come back the way it went", () => {
        // Act
        const values = followed([60, 30, 10, 2, 0, -2, -10, -2, 0, 2, 12, 40], byValue);

        // Assert
        expect(values).toEqual(parallelAt(40));
    });

    it("should end at the same values as without `before` where nothing lies flat", () => {
        // Arrange
        const asked = { mechanism: PARALLEL, targets: [byValue(60)], values: [70, 20, 70] };

        // Act
        const [told, untold, still] = [{ before: [72, 18, 72] }, {}, { before: [70, 20, 70] }].map(before => mechanisms.reach({ ...asked, ...before }));

        // Assert
        expect([told!.reached, untold!.reached]).toEqual([true, true]);
        expect(told!.values).toEqual(parallelAt(60));
        expect(untold!.values).toEqual(parallelAt(60));
        expect(still).toEqual(untold);
    });

    it("should take a `before` that differs by rounding alone for one that stood still", () => {
        // Arrange
        const flat = [180, -90, 180];
        const asked = { mechanism: PARALLEL, targets: [byValue(182)], values: flat };

        // Act
        const [untold, told] = [{}, { before: [flat[0]! + ROUNDING, flat[1]! - ROUNDING, flat[2]! - ROUNDING] }].map(before => mechanisms.reach({ ...asked, ...before }));

        // Assert
        expect(told).toEqual(untold);
    });

    it("should refuse a `before` that is no pose of the mechanism", () => {
        // Act
        const refused = [[1, 2], [1, 2, Number.NaN]].map(before => refusal(() => mechanisms.reach({ mechanism: PARALLEL, targets: [byValue(60)], before })) as InputError);

        // Assert
        expect(refused.map(({ property }) => property)).toEqual(["before", "before"]);
        expect(refused.map(({ message }) => message)).toEqual([
            "`before` holds 2 numbers; the mechanism has 3 joint values: crank angle, coupler angle, rocker angle.", "`before` must be a list of finite numbers.",
        ]);
    });

    it("should stay parallel when it is live and its dial is dragged past where it lies flat, though none of its joints is marked to give way", () => {
        // Arrange
        const unmarked = mechanisms.create({ ...PARALLEL, joints: PARALLEL.joints.map(({ passive: _, ...joint }) => joint) });
        const live = motion.live({ mechanism: unmarked });

        // Act
        WHOLE_WAY.forEach(angle => {
            live.preview({ "crank.angle": angle });
        });

        // Assert
        expect(live.values).toEqual(parallelAt(400));
    });

    it("should stay parallel when it is live and its dial or its pin is dragged past where it lies flat", () => {
        // Arrange
        const [dialled, dragged] = [motion.live({ mechanism: PARALLEL }), motion.live({ mechanism: PARALLEL })];

        // Act
        WHOLE_WAY.forEach(angle => {
            dialled.preview({ "crank.angle": angle });
            dragged.preview({ "pin.position": pinAt(angle) });
        });
        dialled.commit({ "crank.angle": 400 });
        dragged.commit({ "pin.position": pinAt(400) });

        // Assert
        expect(dialled.values).toEqual(parallelAt(400));
        expect(dragged.values).toEqual(parallelAt(400));
    });
});

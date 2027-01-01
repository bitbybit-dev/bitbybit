import { InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { refusal } from "../../__test__/refusal";
import { bodiesOf, boundsOf, FROM_THE_FLANGE as frame, meshesOfTool, openEdgesOf, sharedPlanesOf } from "../../__test__/tool-bodies";
import type * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Extruded = Inputs.Simulation.ExtrudedBody;

const { cells, mechanisms, tools } = new SimulationService();

const extrudedOf = (mechanism: Mechanism): Extruded[] => bodiesOf(mechanism).flatMap(body => (body.type === "extruded" ? [body] : []));

const ribsOf = (rack: Mechanism): Extruded => extrudedOf(rack).find(({ outline }) => outline.length === 3)!;

const forksOf = (rack: Mechanism): Extruded => extrudedOf(rack).find(({ outline }) => outline.length > 20)!;

const isSound = (mechanism: Mechanism): boolean => mechanisms.check({ mechanism }).length === 0 && meshesOfTool(mechanism).flatMap(openEdgesOf).length === 0;

describe("the forks of a rack", () => {
    it.each(["toolRack", "cutterRack"] as const)("should each rest on two brackets, in the middle under its arms and within the height of its beam: %s", kind => {
        // Arrange
        const height = 0.9;

        // Act
        const rack = cells[kind]({ places: 2, height, frame });

        // Assert
        const [ribs, forks] = [ribsOf(rack), forksOf(rack)];
        const beam = extrudedOf(rack).find(({ depth }) => depth > 0.2)!;
        const across = ribs.frames!.map(({ origin }) => origin[1] + ribs.depth / 2);
        const outer = Math.max(...forks.outline.map(([, y]) => y));
        const inner = Math.min(...forks.outline.filter(([x]) => x < 0).map(([, y]) => Math.abs(y)).filter(y => y > 0));
        const low = height + Math.min(...beam.outline.map(([, y]) => y));
        const arms = forks.frames!.flatMap(({ origin }) => [-1, 1].map(side => origin[1] + side * (outer + ribs.depth / 0.8 * -0.5)));
        expect(across).toEqual(arms.map(at => expect.closeTo(at, 6)));
        expect(outer).toBeGreaterThan(inner);
        expect(ribs.frames!.every(({ origin }) => origin[2] - Math.max(...ribs.outline.map(([, down]) => down)) > low)).toBe(true);
    });

    it("should be open at the front, as wide as asked at the place and closed behind it", () => {
        // Act
        const { outline } = forksOf(cells.toolRack({ opening: 0.09, frame }));

        // Assert
        const slot = outline.filter(([x, y]) => Math.abs(Math.hypot(x, y) - 0.045) < 1e-6);
        expect(slot.length).toBeGreaterThan(10);
        expect(Math.max(...slot.map(([x]) => x))).toBeCloseTo(0, 9);
        expect(Math.min(...slot.map(([x]) => x))).toBeCloseTo(-0.045, 6);
        expect(outline.some(([x, y]) => x > 0.045 && Math.abs(y) < 0.045)).toBe(false);
    });

    it("should hold the usual changer plate and the usual cutters by their grooves", () => {
        // Arrange
        const held: [Mechanism, Mechanism][] = [
            [cells.toolRack({ frame }), tools.onChanger({ tool: tools.gripper({}), frame })], [cells.cutterRack({ frame }), tools.endMill({ frame })],
            [cells.cutterRack({ frame }), tools.sawBlade({ frame })], [cells.cutterRack({ frame }), tools.endMill({ diameter: 0.03, frame })],
        ];

        // Act
        const sizes = held.map(([rack, tool]) => {
            const [, seat] = tool.connectors!;
            const at = tool.connectors!.find(({ name }) => name === "seat")!.frame.origin[2];
            const outs = meshesOfTool({ ...tool, links: tool.links!.slice(0, 1) }).flatMap(({ positions }) => Array.from({ length: positions.length / 3 }, (_, corner) => [Math.hypot(positions[corner * 3]!, positions[corner * 3 + 1]!), positions[corner * 3 + 2]!]));
            const slot = forksOf(rack).outline.filter(([x]) => Math.abs(x) < 1e-9).map(([, y]) => Math.abs(y))[0]!;
            const above = outs.filter(([out, up]) => up! > at && up! < at + 0.02 && out! < 0.07).map(([out]) => out!);
            return { seat, slot, widest: Math.max(...above) };
        });

        // Assert
        sizes.forEach(({ slot, widest }) => { expect(widest).toBeGreaterThan(slot + 0.002); });
    });

    it("should be refused below the height of their beam", () => {
        // Act
        const refused = refusal(() => cells.toolRack({ height: 0.05 }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property: "height", message: "`height` is 0.05, too low for a beam of 0.08: it must be more." });
    });

    it("should be told with numbers a person can read when they are too short", () => {
        // Act
        const refused = refusal(() => cells.toolRack({ opening: 0.1 + 0.2, spacing: 1, reach: 0.1 }));

        // Assert
        expect(refused).toMatchObject({ property: "reach", message: "`reach` is 0.1, too little for an opening of 0.3: it must be at least 0.18." });
    });
});

describe("what a cell is furnished with", () => {
    it.each<[string, () => Mechanism]>([
        ["a rack", () => cells.toolRack({ frame })], ["a rack for cutters", () => cells.cutterRack({ frame })], ["a wide rack", () => cells.toolRack({ places: 6, spacing: 0.6, frame })], ["a rack for small tools", () => cells.toolRack({ opening: 0.05, reach: 0.1, spacing: 0.2, frame })],
        ["a table", () => cells.table({ frame })], ["a table with places", () => cells.table({ rows: 2, columns: 3, frame })], ["a flat table", () => cells.table({ height: 0.1, frame })],
        ["a pedestal", () => cells.pedestal({ frame })], ["a flat pedestal", () => cells.pedestal({ height: 0.02, frame })], ["a tall pedestal", () => cells.pedestal({ width: 0.3, height: 1.2, frame })],
        ["a part", () => cells.part({ frame })], ["a changer", () => tools.changer({ frame })], ["a flat changer", () => tools.changer({ height: 0.02, frame })], ["a changer plate", () => tools.onChanger({ tool: { joints: [], connectors: [{ name: "base", link: "empty", frame }], links: [{ name: "empty" }] }, frame })],
        ["an end mill", () => tools.endMill({ frame })], ["a wide end mill", () => tools.endMill({ diameter: 0.05, frame })], ["a very wide end mill", () => tools.endMill({ diameter: 0.08, length: 0.12, frame })], ["a short end mill", () => tools.endMill({ diameter: 0.02, length: 0.05, frame })],
        ["a small end mill", () => tools.endMill({ diameter: 0.004, length: 0.06, collar: 0.04, frame })], ["a saw blade", () => tools.sawBlade({ frame })], ["a small saw blade", () => tools.sawBlade({ diameter: 0.1, frame })], ["a large saw blade", () => tools.sawBlade({ diameter: 0.8, thickness: 0.005, frame })],
    ])("should be closed bodies, and no two looks in one plane, which would flicker: %s", (_, made) => {
        // Act
        const mechanism = made();

        // Assert
        expect(isSound(mechanism)).toBe(true);
        expect(sharedPlanesOf(mechanism)).toEqual([]);
    });

    it("should keep the bolts of a flat pedestal under its top", () => {
        // Act
        const flat = cells.pedestal({ width: 0.4, height: 0.02, frame });

        // Assert
        const bolts = { ...flat, links: [{ ...flat.links![0]!, shape: { ...flat.links![0]!.shape!, bodies: bodiesOf(flat).slice(-1) } }] };
        expect(boundsOf(bolts).max[2]).toBeLessThanOrEqual(0.0161);
    });
});

describe("the collar of a cutter", () => {
    const grooveOf = (mechanism: Mechanism): number[] => {
        const [collar] = bodiesOf(mechanism);
        const profile = collar!.type === "revolved" ? collar!.profile : [];
        const widest = Math.max(...profile.map(([out]) => out));
        return [widest, widest - Math.min(...profile.slice(5, 7).map(([out]) => out)), Math.max(...profile.map(([, up]) => up))];
    };

    it.each<[string, object, number]>([
        ["the usual one", {}, 0.063], ["a wide cutter", { diameter: 0.04 }, 0.063], ["a short one", { length: 0.05 }, 0.063], ["a short and wide one", { diameter: 0.03, length: 0.06 }, 0.063], ["another collar", { collar: 0.05 }, 0.05], ["one wider than its collar", { diameter: 0.08 }, 0.104],
    ])("should be as wide as said, with a groove, below the nut: %s", (_, sizes, wide) => {
        // Act
        const mill = tools.endMill({ ...sizes, frame });

        // Assert
        const [widest, deep, high] = grooveOf(mill) as [number, number, number];
        const nut = bodiesOf(mill)[2]!;
        expect(2 * widest).toBeCloseTo(wide, 6);
        expect(deep).toBeCloseTo(0.16 * widest, 6);
        expect(high).toBeLessThan(nut.type === "revolved" ? nut.profile[0]![1] : 0);
        expect(mill.connectors!.find(({ name }) => name === "seat")!.frame.origin[2]).toBeCloseTo(0.6 * high, 6);
    });
});

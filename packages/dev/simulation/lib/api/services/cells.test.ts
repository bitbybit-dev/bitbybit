import { Base, InputError } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { onFloor, toolCell } from "../../__test__/cells";
import { frameAt } from "../../__test__/mechanisms";
import { refusal } from "../../__test__/refusal";
import { bodiesOf, boundsOf, FROM_THE_FLANGE, meshesOfTool, openEdgesOf } from "../../__test__/tool-bodies";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type CellObject = Inputs.Simulation.CellObject;

const simulation = new SimulationService();
const { cells, mechanisms, robots, tools } = simulation;
const frame = FROM_THE_FLANGE;

const near = (numbers: readonly number[], digits = 9): unknown[] => numbers.map(number => expect.closeTo(number, digits));

const placeOf = ({ connectors = [] }: Mechanism, name: string): Base.Frame => connectors.find(connector => connector.name === name)!.frame;

const FURNITURE: [string, (sizes?: object) => Mechanism][] = [
    ["a rack for tools", sizes => cells.toolRack({ frame, ...sizes })], ["a rack for cutters", sizes => cells.cutterRack({ frame, ...sizes })],
    ["a table", sizes => cells.table({ frame, rows: 2, columns: 3, ...sizes })], ["a pedestal", sizes => cells.pedestal({ frame, ...sizes })], ["a part", sizes => cells.part({ frame, ...sizes })],
];

describe("the furniture of a cell", () => {
    it.each(FURNITURE)("should be a sound mechanism without joints, of closed bodies: %s", (_, make) => {
        // Act
        const mechanism = make();

        // Assert
        const meshes = meshesOfTool(mechanism);
        expect(mechanisms.check({ mechanism })).toEqual([]);
        expect(mechanism.joints).toEqual([]);
        expect(meshes.flatMap(openEdgesOf)).toEqual([]);
        expect(meshes.reduce((sum, { indices }) => sum + indices.length / 3, 0)).toBeLessThan(40_000);
        expect(boundsOf(mechanism).min[2]).toBeCloseTo(0, 6);
        expect(placeOf(mechanism, "base")).toEqual({ origin: near([0, 0, 0]), normal: near([0, 0, 1]), direction: near([1, 0, 0]) });
    });

    it.each([1, 2, 7])("should have a rack with as many places as asked, from left to right seen from its front: %i", (places) => {
        // Act
        const rack = cells.toolRack({ places, spacing: 0.3, height: 1.1, frame });

        // Assert
        const across = rack.connectors!.filter(({ name }) => name.startsWith("place")).map(({ name, frame: { origin } }) => [name, origin[1], origin[2]]);
        const { min, max } = boundsOf(rack);
        expect(across).toEqual(Array.from({ length: places }, (_, at) => [`place ${at + 1}`, expect.closeTo((at - (places - 1) / 2) * 0.3, 9), expect.closeTo(1.1, 9)]));
        expect(max[1] - min[1]).toBeGreaterThan(0.3 * (places - 1));
        expect(max[1]).toBeCloseTo(-min[1], 6);
    });

    it.each<[string, object, number]>([
        ["one place", { places: 1 }, 2], ["the usual one, in meters", {}, 2], ["the usual one, in millimeters", { unit: Base.unitOfLengthEnum.millimetre }, 2], ["a long one", { places: 10 }, 4],
        ["places far apart", { places: 3, spacing: 500 }, 4],
    ])("should stand on as many posts as its length needs, and never on many more than it has places: %s", (_, sizes, posts) => {
        // Act
        const rack = cells.toolRack(sizes);

        // Assert
        const { color } = bodiesOf(rack)[2]!;
        expect(new Set(bodiesOf(rack).filter(body => body.color === color).flatMap(({ frames = [] }) => frames.map(({ origin }) => origin.join(" ")))).size).toBe(posts);
    });

    it("should have a rack whose forks are open to its front, where its tools leave", () => {
        // Act
        const [{ normal, direction }, { sideways, fits }] = [placeOf(cells.toolRack({ frame }), "place 1"), cells.toolRack({ fits: "HSK-F63" }).connectors![1]!];

        // Assert
        expect([normal, direction]).toEqual([near([0, 0, -1]), near([1, 0, 0])]);
        expect({ sideways, fits }).toEqual({ sideways: true, fits: "HSK-F63" });
    });

    it.each([[1, 1], [2, 3], [4, 1]])("should have a table with %i rows of %i places, all of them on its top", (rows, columns) => {
        // Act
        const table = cells.table({ length: 1.2, width: 0.8, height: 0.9, rows, columns, frame });

        // Assert
        const places = table.connectors!.slice(1).map(connector => connector.frame.origin);
        const [first, last] = [places[0]!, places.at(-1)!];
        expect(places).toHaveLength(rows * columns);
        expect(places.every(([x, y, z]) => Math.abs(x) < 0.4 && Math.abs(y) < 0.6 && Math.abs(z - 0.9) < 1e-9)).toBe(true);
        expect([first[0] + last[0], first[1] + last[1]]).toEqual(near([0, 0]));
        expect(rows === 1 || first[0] > last[0]).toBe(true);
        expect(columns === 1 || first[1] < last[1]).toBe(true);
    });

    it("should lift a robot by the height of its pedestal", () => {
        // Act
        const raised = mechanisms.mount({ mechanism: cells.pedestal({ height: 0.6, frame }), connector: "top", mounted: robots.sixAxisArm({ frame }) });

        // Assert
        const [on, off] = [raised, robots.sixAxisArm({ frame })].map(mechanism => placeOf(mechanism, "tool").origin[2]);
        expect(on! - off!).toBeCloseTo(0.6, 9);
    });

    it("should have a part whose grip says how wide it is and how deep fingers go", () => {
        // Act
        const [usual, flat, deep] = [cells.part({ width: 0.08, height: 0.1, frame }), cells.part({ height: 0.02, gripDepth: 0.01, frame }), cells.part({ height: 0.1, gripDepth: 0.07, frame })];

        // Assert
        const grip = usual.connectors!.find(({ name }) => name === "grip")!;
        expect(grip.width).toBe(0.08);
        expect(grip.frame).toEqual({ origin: near([0, 0, 0.07]), normal: near([0, 0, -1]), direction: near([1, 0, 0]) });
        expect([flat, deep].map(part => placeOf(part, "grip").origin[2])).toEqual(near([0.01, 0.03]));
        expect(placeOf(usual, "top").origin).toEqual(near([0, 0, 0.1]));
    });

    it("should draw a part as the caller's own file or bodies", () => {
        // Arrange
        const bodies: Inputs.Simulation.ShapeBody[] = [{ type: "extruded", outline: [[0, 0], [10, 0], [0, 10]], depth: 5 }];

        // Act
        const [fromFile, fromBodies] = [cells.part({ file: "https://parts.example/bracket.glb", part: "bracket" }), cells.part({ bodies, scale: 0.001 })];

        // Assert
        expect(fromFile.links![0]!.shape).toMatchObject({ file: "https://parts.example/bracket.glb", part: "bracket" });
        expect(fromFile.links![0]!.shape!.bodies).toBeUndefined();
        expect(fromBodies.links![0]!.shape).toMatchObject({ bodies, scale: 0.001 });
    });

    it.each<[string, () => unknown, string]>([
        ["no places", () => cells.toolRack({ places: 0 }), "places"], ["half a place", () => cells.toolRack({ places: 1.5 }), "places"], ["too many places", () => cells.toolRack({ places: 101 }), "places"],
        ["forks that would meet", () => cells.toolRack({ spacing: 0.1 }), "spacing"], ["forks too short for their opening", () => cells.toolRack({ opening: 0.3, reach: 0.1, spacing: 1 }), "reach"],
        ["a number for what it fits", () => cells.toolRack({ fits: 7 as never }), "fits"], ["a rack of no height", () => cells.toolRack({ height: 0 }), "height"],
        ["a table of too many places", () => cells.table({ rows: 11, columns: 10 }), "rows"], ["a flat table", () => cells.table({ height: -1 }), "height"], ["no pedestal", () => cells.pedestal({ width: 0 }), "width"],
        ["a grip below the part", () => cells.part({ height: 0.05, gripDepth: 0.06 }), "gripDepth"], ["a part flatter than the usual grip is deep", () => cells.part({ height: 0.02 }), "gripDepth"], ["a grip above the part", () => cells.part({ gripDepth: -0.01 }), "gripDepth"], ["a part without weight", () => cells.part({ mass: 0 }), "mass"], ["a part of a color without a name", () => cells.part({ color: "" }), "color"],
    ])("should be refused by the name of the input: %s", (_, act, property) => {
        // Act
        const refused = refusal(act);

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property });
    });

    it("should let one place stand alone however narrow its rack is said to be", () => {
        // Act
        const rack = cells.toolRack({ places: 1, spacing: 0.01 });

        // Assert
        expect(mechanisms.check({ mechanism: rack })).toEqual([]);
    });
});

describe("a cell", () => {
    const rack = cells.object({ name: "rack", mechanism: cells.toolRack({}) });
    const gripper = (more: Partial<CellObject> = {}): CellObject => ({ name: "gripper", mechanism: tools.onChanger({ tool: tools.gripper({}) }), on: "rack", ...more });

    it("should be plain JSON that names where each object stands, the usual places filled in", () => {
        // Act
        const cell = cells.create({ objects: [rack, gripper(), gripper({ name: "second", place: "place 3" })] });

        // Assert
        const stands = cell.objects.map(({ name, on, place, by }) => ({ name, on, place, by }));
        expect(stands).toEqual([{ name: "rack" }, { name: "gripper", on: "rack", place: "place 1", by: "seat" }, { name: "second", on: "rack", place: "place 3", by: "seat" }]);
        expect(JSON.parse(JSON.stringify(cell))).toEqual(cell);
        expect(cells.create(cell)).toEqual(cell);
    });

    it("should stand an object by its connector exactly on the place, and what stands on that with it", () => {
        // Arrange
        const table = cells.object({ name: "table", mechanism: cells.table({ height: 0.5, frame: onFloor(2, 1, [0, 0, 1]) }) });
        const tray = cells.object({ name: "tray", mechanism: cells.table({ length: 0.3, width: 0.2, height: 0.1 }), on: "table" });
        const part = cells.object({ name: "part", mechanism: cells.part({}), on: "tray" });

        // Act
        const pose = cells.pose({ cell: cells.create({ objects: [part, tray, table] }) });

        // Assert
        const at = pose.connectors.find(({ name }) => name === "part: base")!.frame;
        expect(at).toEqual({ origin: near([2, 0.6, 1]), normal: near([0, 1, 0]), direction: near([0, 0, 1]) });
        expect(pose.objects).toEqual([{ name: "part", on: "tray", place: "place 1", by: "base" }, { name: "tray", on: "table", place: "place 1", by: "base" }, { name: "table" }]);
    });

    it("should convert every object to the first unit that is named", () => {
        // Arrange
        const { millimetre, inch } = Inputs.Base.unitOfLengthEnum;
        const table = cells.object({ name: "table", mechanism: cells.table({ height: 500, unit: millimetre }) });
        const part = cells.object({ name: "part", mechanism: cells.part({ height: 4, unit: inch }), on: "table" });

        // Act
        const cell = cells.create({ objects: [table, part] });

        // Assert
        const { connectors } = cells.pose({ cell });
        expect(cell.objects.map(({ mechanism }) => mechanism.unit)).toEqual(["mm", "mm"]);
        expect(connectors.find(({ name }) => name === "part: top")!.frame.origin[1]).toBeCloseTo(601.6, 6);
    });

    it.each<[string, () => CellObject[], string]>([
        ["a taken place", () => [rack, gripper({ place: "place 2" }), gripper({ name: "second", place: "place 2" })], "`objects[2].place` is taken: `gripper` is at `place 2` of `rack`"],
        ["a name twice", () => [rack, rack], "`objects[1].name` is `rack`, which another object has already"],
        ["a name nobody has", () => [rack, gripper({ on: "shelf" })], "`objects[1].on` names `shelf`, which is no object of the cell: it has `rack` and `gripper`"],
        ["a number for the object it stands on", () => [rack, gripper({ on: 7 as never })], "`objects[1].on` names `number`, which is no object of the cell: it has `rack` and `gripper`"],
        ["a place of an object that has none", () => [{ name: "stone", mechanism: { joints: [{ name: "pin", type: "revolute", child: "rock", frame }] } }, gripper({ on: "stone", place: "top" })], "`objects[1].place` names `top`, which is no connector of `stone`: it has none"],
        ["a place it does not have", () => [rack, gripper({ place: "place 4" })], "`objects[1].place` names `place 4`, which is no connector of `rack`: it has `base`, `place 1`, `place 2` and `place 3`"],
        ["a ring", () => [{ ...gripper({ on: "b" }), name: "a", place: "tcp" }, { ...gripper({ on: "a" }), name: "b", place: "tcp" }], "`objects[1].on` names `a`, which stands on `b` itself"],
        ["an object on itself", () => [gripper({ on: "gripper", place: "tcp" })], "`objects[0].on` names the object itself"],
        ["a tool that does not fit", () => [{ ...rack, mechanism: cells.toolRack({ fits: "HSK-F63" }) }, gripper()], "`objects[1].place` does not fit: `seat` of `gripper` fits `tool changer`, and `place 1` of `rack` `HSK-F63`"],
        ["a connector that moves", () => [rack, gripper({ mechanism: robots.sixAxisArm({}), by: "tool" })], "`objects[1].by` names `tool`, which is on"],
        ["a place without `on`", () => [{ ...rack, place: "place 1" }], "`objects[0].place` needs `on`, the object it stands on"],
        ["a holder without a usual place", () => [{ name: "floor", mechanism: { joints: [], links: [{ name: "slab" }], connectors: [{ name: "a", link: "slab", frame }, { name: "b", link: "slab", frame }] } }, gripper({ on: "floor" })], "`objects[1].place` is left out, and `floor` has no usual one: name one of its connectors, `a` and `b`"],
        ["a mechanism that is not sound", () => [{ name: "odd", mechanism: { joints: 7 } as never }], "`objects[0].mechanism.joints` must be a list"],
        ["an object that is no mechanism", () => [{ name: "odd", mechanism: 7 as never }], "`objects[0].mechanism` must be an object with a list of `joints`"],
        ["a number for a name", () => [{ name: 7 as never, mechanism: cells.part({}) }], "`objects[0].name` must be a name"],
        ["fingers that no joint closes", () => [{ name: "claw", mechanism: { joints: [], links: [{ name: "palm" }], connectors: [{ name: "tcp", link: "palm", frame, fingers: 7 as never }] } }], "`objects[0].mechanism.connectors[0].fingers` must name the `joint` that closes them"],
        ["no list", () => 7 as never, "`objects` must be a list of objects"],
        ["no objects", () => [], "`objects` is empty; a cell has at least one object"],
    ])("should be refused in words: %s", (_, objects, message) => {
        // Act
        const refused = refusal(() => cells.create({ objects: objects() }));

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property: "objects", message: expect.stringContaining(message) });
    });

    it("should mark a loose part by its own size, however far from the origin it starts", () => {
        // Arrange
        const marksOf = (height: number, loose: boolean): number[] => {
            const part = cells.part({ length: 0.04, width: 0.04, height: 0.06, frame: frameAt([0, height, 0], [0, 1, 0]) });
            const { linkLength, links } = cells.pose({ cell: cells.create({ objects: [cells.object({ name: "part", mechanism: part, loose })] }) });
            return [linkLength, ...links[0]!.lines.flatMap(({ start, end }) => [start, end].flatMap(([x, y, z]) => [x, y - height, z]))];
        };

        // Act
        const [standing, loose, far] = [marksOf(0, false), marksOf(0, true), marksOf(2, true)];

        // Assert
        expect([loose, far]).toEqual([near(standing), near(standing)]);
        expect(standing[0]).toBeCloseTo(0.06);
    });

    it("should be refused when it was put together by hand from different units", () => {
        // Arrange
        const { objects } = cells.create({ objects: [rack] });
        const table = { name: "table", mechanism: cells.table({ unit: Inputs.Base.unitOfLengthEnum.millimetre }) };

        // Act
        const refused = refusal(() => cells.pose({ cell: { objects: [...objects, table] } }));

        // Assert
        expect(refused).toMatchObject({ property: "cell", message: "`cell` cannot be used: `objects` are in different units, m and mm; `cells.create` converts them to one." });
    });

    it.each<[string, () => unknown, string]>([
        ["an object without a name", () => cells.object({ name: "", mechanism: cells.part({}) }), "name"], ["an object at a number", () => cells.object({ mechanism: cells.part({}), on: "rack", place: 2 as never }), "place"], ["an object that is no mechanism", () => cells.object({ mechanism: { joints: 7 } as never }), "mechanism"],
        ["a cell that is none", () => cells.pose({ cell: 7 as never }), "cell"], ["a cell with a field of its own", () => cells.pose({ cell: { objects: [], lights: 3 } as never }), "cell"], ["a later format", () => cells.pose({ cell: { schemaVersion: 2, objects: [rack] } as never }), "cell"],
    ])("should name what is wrong with %s", (_, act, property) => {
        // Act
        const refused = refusal(act);

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property });
    });
});

describe("the steps of a program", () => {
    it("should be plain JSON with what is given, the lengths it goes by and their unit", () => {
        // Act
        const steps = [cells.takeStep({ object: "part", distance: 0.2 }), cells.putStep({ object: "part", on: "table", place: "place 2" }), cells.moveStep({ frame: frameAt([1, 1, 0]) }), cells.followStep({ frames: [frameAt([1, 1, 0]), frameAt([1, 1, 1])], on: "part" }), cells.setStep({ value: 30 }), cells.waitStep({ seconds: 2 })];

        // Assert
        expect(steps).toStrictEqual([
            { type: "take", object: "part", distance: 0.2, unit: "m" }, { type: "put", object: "part", on: "table", place: "place 2", distance: 0.15, unit: "m" }, { type: "move", frame: frameAt([1, 1, 0]), travel: "joints" },
            { type: "follow", frames: [frameAt([1, 1, 0]), frameAt([1, 1, 1])], on: "part", speed: 0.1, distance: 0.15, unit: "m" }, { type: "set", object: "turntable", joint: "turntable", value: 30 }, { type: "wait", seconds: 2 },
        ]);
    });

    it.each<[string, () => unknown, string]>([
        ["a move to nowhere", () => cells.moveStep({}), "frame"], ["a move to two things", () => cells.moveStep({ frame: frameAt([0, 0, 0]), values: [1] }), "frame"], ["a move by an unknown way", () => cells.moveStep({ values: [1], travel: "hopping" as never }), "travel"],
        ["a path of one frame", () => cells.followStep({ frames: [frameAt([0, 0, 0])] }), "frames"], ["a way of no length", () => cells.takeStep({ distance: 0 }), "distance"], ["an empty name", () => cells.putStep({ on: "" }), "on"], ["a wait of no time", () => cells.waitStep({ seconds: 0 }), "seconds"], ["a value that is none", () => cells.setStep({ value: Number.NaN }), "value"],
    ])("should be refused by the name of the input: %s", (_, act, property) => {
        // Act
        const refused = refusal(act);

        // Assert
        expect(refused).toBeInstanceOf(InputError);
        expect(refused).toMatchObject({ property });
    });

    it("should be named by its number in a program when it is written by hand and wrong", () => {
        // Arrange
        const { cell } = toolCell(simulation);

        // Act
        const refused = refusal(() => cells.program({ cell, steps: [{ type: "wait", seconds: 1 }, { type: "dance" } as never, { type: "take" } as never] }));

        // Assert
        expect(refused).toMatchObject({ name: "InputError", property: "steps", message: "`steps[1].type` must be one of take, put, move, follow, set, wait; `steps[2].object` is missing." });
    });

    it("should have its places farther apart for tools than for cutters", () => {
        // Act
        const [wide, narrow] = [cells.toolRack({ frame }), cells.cutterRack({ frame })];

        // Assert
        const [far, close] = [wide, narrow].map(mechanism => placeOf(mechanism, "place 2").origin[1] - placeOf(mechanism, "place 1").origin[1]);
        expect([far, close]).toEqual(near([0.4, 0.1]));
    });
});

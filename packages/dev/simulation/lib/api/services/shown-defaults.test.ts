import type { Base, DtoClass, DtoConstructor } from "@bitbybit-dev/base";
import { lengthsOf } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { EDGE, toolCell } from "../../__test__/cells";
import * as Inputs from "../inputs";
import { SimulationService } from "../simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
type Made = [name: string, make: (inputs: object) => Mechanism, Dto: DtoConstructor, unused?: string[]];

const simulation = new SimulationService();
const { cells, mechanisms, robots, tools } = simulation;
const { millimetre } = Inputs.Base.unitOfLengthEnum;
const Dtos = Inputs.Simulation;

const MADE: Made[] = [
    ["six-axis arm", inputs => robots.sixAxisArm(inputs), Dtos.SixAxisArmDto], ["cobot", inputs => robots.cobot(inputs), Dtos.CobotDto],
    ["SCARA", inputs => robots.scara(inputs), Dtos.ScaraDto], ["delta", inputs => robots.delta(inputs), Dtos.DeltaDto],
    ["rail", inputs => robots.rail(inputs), Dtos.RailDto], ["turntable", inputs => robots.turntable(inputs), Dtos.TurntableDto], ["humanoid", inputs => robots.humanoid(inputs), Dtos.HumanoidDto],
    ["gripper", inputs => tools.gripper(inputs), Dtos.GripperDto], ["suction cup", inputs => tools.suctionCup(inputs), Dtos.SuctionCupDto],
    ["spindle", inputs => tools.spindle(inputs), Dtos.SpindleDto], ["end mill", inputs => tools.endMill(inputs), Dtos.EndMillDto, ["cornerRadius", "tipDiameter"]],
    ["taper", inputs => tools.endMill({ ...inputs, tip: Dtos.endMillTipEnum.taper }), Dtos.EndMillDto], ["saw blade", inputs => tools.sawBlade(inputs), Dtos.SawBladeDto],
    ["hot wire", inputs => tools.hotWire(inputs), Dtos.HotWireDto], ["diamond wire", inputs => tools.diamondWire(inputs), Dtos.DiamondWireDto],
    ["changer", inputs => tools.changer(inputs), Dtos.ChangerDto], ["changer plate", inputs => tools.onChanger({ tool: tools.gripper({}), ...inputs }), Dtos.ToolOnChangerDto],
    ["tool rack", inputs => cells.toolRack(inputs), Dtos.ToolRackDto], ["cutter rack", inputs => cells.cutterRack(inputs), Dtos.CutterRackDto],
    ["table", inputs => cells.table(inputs), Dtos.CellTableDto], ["pedestal", inputs => cells.pedestal(inputs), Dtos.PedestalDto], ["part", inputs => cells.part(inputs), Dtos.CellPartDto],
];

const STEPS_AND_BASES: DtoClass[] = [
    Dtos.TakeStepDto, Dtos.PutStepDto, Dtos.FollowStepDto, Dtos.CellProgramDto, Dtos.CreateToolDto, Dtos.ChangerSharedDto, Dtos.RackSharedDto,
    Dtos.CollisionSharedDto, Dtos.CheckCollisionsDto, Dtos.WatchCollisionsDto,
];

const lengthsShown = (Dto: DtoConstructor): [string, number][] => {
    const shown = Object.entries(new Dto());
    return Object.keys(lengthsOf(Dto) ?? {}).flatMap(name => shown.filter((entry): entry is [string, number] => entry[0] === name && typeof entry[1] === "number"));
};

const roughly = (value: unknown): unknown => {
    if (typeof value === "number") {
        return expect.closeTo(value, 4);
    }
    if (Array.isArray(value)) {
        return value.map(roughly);
    }
    return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value).map(([name, held]) => [name, roughly(held)])) : value;
};

describe.each(MADE)("the numbers a component shows for a %s", (_, make, Dto, unused = []) => {
    it("should be the ones it is made with", () => {
        // Act
        const [untouched, typed] = [make({}), make(new Dto())];

        // Assert
        expect(lengthsShown(Dto).length).toBeGreaterThan(0);
        expect(typed).toEqual(untouched);
    });

    it("should be converted for a unit that is given alone, and used as they stand when they are typed", () => {
        // Arrange
        const lengths = lengthsShown(Dto);
        const inMillimeters = Object.fromEntries(lengths.map(([name, meters]) => [name, meters * 1000]));

        // Act
        const [alone, typed] = [make({ unit: millimetre }), make({ unit: millimetre, ...inMillimeters })];

        // Assert
        expect(typed).toEqual(roughly(alone));
    });

    it("should each change what is made, unless its shape has no use for them", () => {
        // Arrange
        const untouched = make({});

        // Act
        const same = lengthsShown(Dto).filter(([name, meters]) => {
            const changed = make({ [name]: meters * (name === "tipDiameter" ? 1.01 : 0.99) });
            return JSON.stringify(changed) === JSON.stringify(untouched);
        });

        // Assert
        expect(same.map(([name]) => name)).toEqual(unused);
    });
});

describe("the lengths the inputs declare", () => {
    it("should each be tried above or in the steps below", () => {
        // Arrange
        const tried = new Set<unknown>([...MADE.map(([, , Dto]) => Dto), ...STEPS_AND_BASES]);

        // Act
        const declared = Object.entries(Dtos).filter(([, Dto]) => typeof Dto === "function" && lengthsOf(Dto as DtoClass) !== undefined);

        // Assert
        expect(declared.filter(([, Dto]) => !tried.has(Dto)).map(([name]) => name)).toEqual([]);
        expect(declared.length).toBeGreaterThan(MADE.length);
    });

    it("should count undefined and null as left out in another unit", () => {
        // Arrange
        const alone = tools.gripper({ unit: millimetre });

        // Act
        const unset = [undefined, null].map(length => tools.gripper({ unit: millimetre, length } as object));

        // Assert
        expect(unset).toEqual([alone, alone]);
    });

    it("should be taken as they stand from inputs made with new, which already hold them", () => {
        // Arrange
        const inputs = new Dtos.GripperDto();
        inputs.unit = millimetre;

        // Act
        const made = tools.gripper(inputs);

        // Assert
        expect(made).toEqual(tools.gripper({ unit: millimetre, length: 0.15, opening: 0.1 }));
    });

    it("should not refuse a size that says the same as the one it is measured against", () => {
        expect(() => cells.part({ unit: Inputs.Base.unitOfLengthEnum.inch, height: 1.1811 })).not.toThrow();
    });
});

describe("the numbers the steps of a cell show", () => {
    const { cell } = toolCell(simulation);
    const inMillimeters = cells.create({ objects: cell.objects.map(({ mechanism, ...object }) => ({ ...object, mechanism: mechanisms.toUnit({ mechanism, unit: millimetre }) })) });
    const edgeIn = (perMeter: number): Base.Frame[] => EDGE.map(({ origin: [x, y, z], ...frame }) => ({ ...frame, origin: [x * perMeter, y * perMeter, z * perMeter] }));

    it("should be the ones a program goes by when a step leaves them out", () => {
        // Arrange
        const { distance: along, speed } = new Dtos.FollowStepDto();
        const { distance: after } = new Dtos.PutStepDto();
        const { distance: before } = new Dtos.TakeStepDto();
        const stepsWith = (follow: object, put: object, take: object): Inputs.Simulation.CellStep[] => [
            { type: "follow", frames: EDGE, on: "part", place: "top", ...follow }, { type: "put", object: "spindle", on: "rack", place: "place 1", ...put }, { type: "take", object: "gripper", ...take },
        ];

        // Act
        const [leftOut, shown] = [cells.program({ cell, steps: stepsWith({}, {}, {}) }), cells.program({ cell, steps: stepsWith({ distance: along, speed }, { distance: after }, { distance: before }), speed: new Dtos.CellProgramDto().speed })];

        // Assert
        expect([before, along, after, speed]).toEqual([0.15, 0.15, 0.15, 0.1]);
        expect(shown).toEqual(leftOut);
    });

    it("should move the robot the same way in a cell of another unit, whichever unit the step names", () => {
        // Arrange
        const made = (perMeter: number, named: object = {}): Inputs.Simulation.CellStep[] => [
            cells.followStep({ frames: edgeIn(perMeter), on: "part", place: "top", ...named }), cells.putStep({ object: "spindle", on: "rack", place: "place 1", ...named }), cells.takeStep({ object: "gripper", ...named }),
        ];

        // Act
        const meters = cells.program({ cell, steps: made(1) });
        const millimeters = [{}, { unit: millimetre }].map(named => cells.program({ cell: inMillimeters, steps: made(1000, named), ...named }));

        // Assert
        expect(made(1000, { unit: millimetre })).toEqual([
            expect.objectContaining({ speed: 100, distance: 150, unit: "mm" }), expect.objectContaining({ distance: 150, unit: "mm" }), expect.objectContaining({ distance: 150, unit: "mm" }),
        ]);
        millimeters.forEach(program => {
            expect(program.message).toBe(meters.message);
            expect(program.seconds).toBeCloseTo(meters.seconds, 1);
        });
    });

    it("should be read in the unit of the step or the program that has them, and in the cell's where a step names none", () => {
        // Arrange
        const take = { type: "take", object: "gripper" } as const;
        const put = cells.putStep({ object: "spindle", on: "rack", place: "place 1" });
        const taken = (own: object, settings: object = {}): number => cells.program({ cell: inMillimeters, steps: [put, { ...take, ...own }], ...settings }).seconds;

        // Act
        const [far, inTheCells, inMeters, inInches] = [taken({ distance: 0.254, unit: "m" }), taken({ distance: 254 }), taken({ distance: 0.254, unit: "m" }, { speed: 0.254 }), taken({ distance: 10, unit: "in" }, { speed: 10, unit: "in" })];

        // Assert
        expect(inTheCells).toBeCloseTo(far, 6);
        expect(inInches).toBeCloseTo(inMeters, 6);
        expect(inMeters).toBeGreaterThan(far);
        expect(far).toBeGreaterThan(taken({}));
    });

    it("should be in the unit of the program in a cell that names none", () => {
        // Arrange
        const unitless = cells.create({ objects: inMillimeters.objects.map(({ mechanism: { unit: _unit, ...mechanism }, ...object }) => ({ ...object, mechanism })) });
        const step = { type: "follow", frames: edgeIn(1000), on: "part", place: "top" } as const;

        // Act
        const [named, unnamed] = [inMillimeters, unitless].map(each => cells.program({ cell: each, steps: [step], unit: millimetre }));

        // Assert
        expect(unnamed!.seconds).toBeCloseTo(named!.seconds, 6);
        expect(unnamed!.message).toBe(named!.message);
    });

    it("should refuse a unit nobody knows", () => {
        // Act
        const wrong = [() => cells.takeStep({ object: "part", unit: "yard" as never }), () => cells.program({ cell, steps: [{ type: "take", object: "gripper", unit: "yard" as never }] }), () => cells.program({ cell, steps: [cells.waitStep({})], unit: "yard" as never })];

        // Assert
        expect(wrong[0]).toThrow("`unit` must be one of mm, cm, m, in.");
        expect(wrong[1]).toThrow("`steps[0].unit` must be one of mm, cm, m, in.");
        expect(wrong[2]).toThrow("`unit` must be one of mm, cm, m, in.");
    });

    it("should stand in a step made from what its component shows", () => {
        // Act
        const steps = [cells.takeStep(new Dtos.TakeStepDto("part")), cells.putStep(new Dtos.PutStepDto("part", "table")), cells.followStep(new Dtos.FollowStepDto(EDGE))];

        // Assert
        expect(steps).toEqual([{ type: "take", object: "part", distance: 0.15, unit: "m" }, { type: "put", object: "part", on: "table", distance: 0.15, unit: "m" }, { type: "follow", frames: EDGE, speed: 0.1, distance: 0.15, unit: "m" }]);
    });
});

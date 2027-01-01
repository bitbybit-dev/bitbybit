import type { DtoClass } from "@bitbybit-dev/base";
import { lengthsOf } from "@bitbybit-dev/base";
import { describe, expect, it } from "vitest";
import { errorFrom, TIME_STAMP } from "../../__test__/build-setup";
import type { IfcModel } from "../../model/model-types";
import { IFCService } from "../ifc-service";
import * as Inputs from "../inputs";

type Sizes = Readonly<Record<string, unknown>>;
type Sized = [name: string, Dto: DtoClass, add: (model: IfcModel, sizes: Sizes, long: number) => IfcModel, meters: Readonly<Record<string, number>>, more?: Sizes];

const ifc = new IFCService();
const Dtos = Inputs.IFC;
const { circle, iShape } = Dtos.profileKindEnum;
const { metre, centimetre, millimetre, inch } = Inputs.Base.unitOfLengthEnum;

const room = (long: number): Inputs.Base.Point2[] => [[0, 0], [long, 0], [long, long / 2], [0, long / 2]];
const storey = "ground";
const wall = "south";

const SIZED: Sized[] = [
    ["storey", Dtos.AddStoreyDto, (model, sizes) => ifc.spatial.addStorey({ model, id: "upper", ...sizes }), { elevation: 3.2 }],
    ["storey's new elevation", Dtos.SetStoreyElevationDto, (model, sizes) => ifc.spatial.setElevation({ model, storey, ...sizes }), { elevation: 0.45 }],
    ["material layer", Dtos.MaterialLayerDto, (model, sizes) => ifc.materials.addLayerSet({ model, name: "Set", layers: [{ ...sizes }] }), { thickness: 0.12 }],
    ["space", Dtos.AddSpaceDto, (model, sizes, long) => ifc.spaces.add({ model, storey, id: "space", outline: room(long), ...sizes }), { height: 2.6, baseOffset: 0.1 }],
    ["wall", Dtos.AddWallDto, (model, sizes, long) => ifc.walls.add({ model, storey, id: "wall", start: [0, long], end: [long, long], ...sizes }), { height: 2.7, thickness: 0.25, baseOffset: 0.1 }],
    ["edited wall", Dtos.EditWallDto, (model, sizes) => ifc.walls.edit({ model, wall, ...sizes }), { height: 2.7, thickness: 0.25, baseOffset: 0.1 }],
    ["opening", Dtos.AddOpeningDto, (model, sizes) => ifc.openings.add({ model, wall, id: "opening", ...sizes }), { offset: 5.5, sill: 0.3, width: 1.1, height: 1.9 }],
    ["edited opening", Dtos.EditOpeningDto, (model, sizes) => ifc.openings.edit({ model, opening: "hole", ...sizes }), { offset: 5.5, sill: 0.3, width: 1.1, height: 1.9 }],
    ["door type", Dtos.AddDoorTypeDto, (model, sizes) => ifc.doors.addType({ model, id: "type", ...sizes }), { width: 0.8, height: 2, liningThickness: 0.04, liningDepth: 0.12, panelThickness: 0.05 }, { handle: Dtos.doorHandleEnum.lever }],
    ["door", Dtos.AddDoorDto, (model, sizes) => ifc.doors.add({ model, wall, doorType: "door", id: "placed", ...sizes }), { offset: 5.5, sill: 0.1 }],
    ["window type", Dtos.AddWindowTypeDto, (model, sizes) => ifc.windows.addType({ model, id: "type", ...sizes }), { width: 0.9, height: 1.3, frameThickness: 0.05, frameDepth: 0.07, glassThickness: 0.03 }],
    ["window", Dtos.AddWindowDto, (model, sizes) => ifc.windows.add({ model, wall, windowType: "window", id: "placed", ...sizes }), { offset: 5.5, sill: 0.8 }],
    ["slab", Dtos.AddSlabDto, (model, sizes, long) => ifc.slabs.add({ model, storey, id: "slab", outline: room(long), ...sizes }), { thickness: 0.25, topOffset: -0.05 }],
    ["column", Dtos.AddColumnDto, (model, sizes) => ifc.columns.add({ model, storey, id: "column", ...sizes }), { height: 2.8, baseOffset: 0.1, width: 0.2, depth: 0.4 }],
    ["round column", Dtos.AddColumnDto, (model, sizes) => ifc.columns.add({ model, storey, id: "column", ...sizes }), { radius: 0.2 }, { profile: circle }],
    ["beam", Dtos.AddBeamDto, (model, sizes, long) => ifc.beams.add({ model, storey, id: "beam", start: [0, 0, 0], end: [long, 0, 0], ...sizes }), { width: 0.2, depth: 0.4, webThickness: 0.012, flangeThickness: 0.02 }, { profile: iShape }],
    ["member", Dtos.AddMemberDto, (model, sizes, long) => ifc.members.add({ model, storey, id: "member", start: [0, 0, 0], end: [long, 0, long], ...sizes }), { width: 0.1, depth: 0.15 }],
    ["roof", Dtos.AddRoofDto, (model, sizes, long) => ifc.roofs.add({ model, storey, id: "roof", outline: room(long), ...sizes }), { thickness: 0.3, overhang: 0.5, baseOffset: 3 }],
    ["terrain", Dtos.AddTerrainDto, (model, sizes, long) => ifc.site.addTerrain({ model, id: "terrain", outline: room(long), ...sizes }), { depth: 1.5, elevation: -0.1 }],
    ["tree", Dtos.AddTreeDto, (model, sizes) => ifc.site.addTree({ model, id: "tree", ...sizes }), { elevation: -0.1, height: 6, crownRadius: 2, trunkRadius: 0.1 }],
];

const HOUSES = [["millimetres", Dtos.lengthUnitEnum.millimetre, 1], ["centimetres", Dtos.lengthUnitEnum.centimetre, 10], ["metres", Dtos.lengthUnitEnum.metre, 1000]] as const;

function house(lengthUnit: Inputs.IFC.lengthUnitEnum, long: number): IfcModel {
    const created = ifc.model.create({ seed: "sizes", lengthUnit });
    const stories = ifc.spatial.addStorey({ model: created, id: storey });
    const walled = ifc.walls.add({ model: stories, storey, id: wall, start: [0, 0], end: [long, 0] });
    const doors = ifc.doors.addType({ model: walled, id: "door" });
    const windows = ifc.windows.addType({ model: doors, id: "window" });
    return ifc.openings.add({ model: windows, wall, id: "hole" });
}

const written = (model: IfcModel): string => ifc.model.write({ model, timeStamp: TIME_STAMP });
const inEach = (sizes: Readonly<Record<string, number>>, perUnit: number): Sizes => Object.fromEntries(Object.entries(sizes).map(([name, value]) => [name, Number((value * perUnit).toPrecision(15))]));

describe.each(HOUSES)("the sizes of building elements in a model in %s", (_, lengthUnit, millimetresEach) => {
    const long = 10000 / millimetresEach;
    const model = house(lengthUnit, long);

    it.each(SIZED)("should make the same %s from sizes in any unit", (_name, _Dto, add, meters, more = {}) => {
        // Arrange
        const inModel = written(add(model, { ...inEach(meters, 1000 / millimetresEach), ...more }, long));

        // Act
        const made = [[metre, 1], [centimetre, 100], [millimetre, 1000], [inch, 1 / 0.0254]] as const;
        const same = made.map(([unit, perMeter]) => written(add(model, { ...inEach(meters, perMeter), ...more, unit }, long)) === inModel);

        // Assert
        expect(same).toEqual([true, true, true, true]);
    });

    it.each(SIZED)("should keep the usual sizes of the %s when a unit is chosen alone", (_name, _Dto, add, _meters, more = {}) => {
        // Act
        const [untouched, inInches, unset] = [{}, { unit: inch }, { unit: null }].map(unit => written(add(model, { ...more, ...unit }, long)));

        // Assert
        expect(inInches).toBe(untouched);
        expect(unset).toBe(untouched);
    });
});

describe("the building elements tried here", () => {
    const model = house(Dtos.lengthUnitEnum.millimetre, 10000);

    it("should be all whose inputs have lengths, with every length given", () => {
        // Arrange
        const held: readonly unknown[] = Object.values(Dtos);
        const classes = held.filter((value): value is DtoClass => typeof value === "function" && value !== Dtos.MemberSharedDto);
        const sections = SIZED.filter(([, Dto]) => Object.getPrototypeOf(Dto) === Dtos.MemberSharedDto);
        const triedOf = (Dto: DtoClass): Sized[] => [...SIZED.filter(([, tried]) => tried === Dto), ...(Object.getPrototypeOf(Dto) === Dtos.MemberSharedDto ? sections : [])];

        // Act
        const missing = classes.flatMap(Dto => {
            const given = new Set(triedOf(Dto).flatMap(([, , , meters]) => Object.keys(meters)));
            return Object.keys(lengthsOf(Dto) ?? {}).filter(length => !given.has(length)).map(length => `${Dto.name}.${length}`);
        });

        // Assert
        expect(classes.filter(Dto => lengthsOf(Dto) !== undefined && !SIZED.some(([, tried]) => tried === Dto))).toEqual([]);
        expect(missing).toEqual([]);
    });

    it.each(SIZED)("should refuse a %s in a unit there is not", (_name, _Dto, add, meters, more = {}) => {
        // Act
        const refused = errorFrom(() => add(model, { ...meters, ...more, unit: "furlong" }, 10000));

        // Assert
        expect(refused.message).toMatch(/unit 'furlong' is not one of/);
    });
});

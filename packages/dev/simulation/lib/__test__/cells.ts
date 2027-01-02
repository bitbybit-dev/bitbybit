import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { SimulationService } from "../api/simulation-service";

export interface CellNumbers {
    places?: number;
    spacing?: number;
    rackAt?: number;
    side?: 1 | -1;
    waitsAt?: string;
    unit?: Base.unitOfLengthEnum;
}

export interface MadeCell {
    cell: Simulation.Cell;
    steps: Simulation.CellStep[];
}

const DOWN = { normal: [0, 0, -1], direction: [1, 0, 0] } satisfies Omit<Base.Frame, "origin">;

export const frameIn = ({ connectors }: Simulation.CellPose, name: string): Base.Frame => connectors.find(connector => connector.name === name)!.frame;

export const standIn = ({ objects }: Simulation.CellPose, name: string): string => {
    const { on, place } = objects.find(object => object.name === name)!;
    return `${place} of ${on}`;
};

export const onFloor = (x: number, z: number, direction: Base.Vector3): Base.Frame => ({ origin: [x, 0, z], normal: [0, 1, 0], direction });

export const EDGE: Base.Frame[] = ([[-0.08, 0.02, 0], [0.08, 0.02, 0], [0.08, -0.02, 0]] satisfies Base.Point3[]).map(origin => ({ origin, ...DOWN }));

export const toolCell = ({ cells, mechanisms, robots, tools }: SimulationService, { places = 3, spacing = 0.4, rackAt = 0.95, side = 1, waitsAt = "place 2" }: CellNumbers = {}): MadeCell => {
    const cell = cells.create({
        objects: [
            cells.object({ name: "robot", mechanism: mechanisms.mount({ mechanism: robots.kuka({}), mounted: tools.changer({}) }) }),
            cells.object({ name: "rack", mechanism: cells.toolRack({ places, spacing, frame: onFloor(0.2, -side * rackAt, [0, 0, side]) }) }),
            cells.object({ name: "table", mechanism: cells.table({ length: 1, height: 0.5, columns: 2, frame: onFloor(1.1, 0, [-1, 0, 0]) }) }),
            cells.object({ name: "part", mechanism: cells.part({ length: 0.2, width: 0.08, height: 0.1 }), on: "table" }),
            cells.object({ name: "spindle", mechanism: tools.onChanger({ tool: tools.spindle({ cutter: tools.endMill({}) }) }), on: "robot", place: "tool" }),
            cells.object({ name: "gripper", mechanism: tools.onChanger({ tool: tools.gripper({}) }), on: "rack", place: waitsAt }),
        ],
    });
    const steps = [
        cells.followStep({ frames: EDGE, on: "part", place: "top" }),
        cells.putStep({ object: "spindle", on: "rack", place: "place 1" }),
        cells.takeStep({ object: "gripper" }),
        cells.takeStep({ object: "part" }),
        cells.putStep({ object: "part", on: "table", place: "place 2" }),
    ];
    return { cell, steps };
};

export const cellWith = ({ cells }: SimulationService, robot: Simulation.Mechanism, object: Omit<Simulation.CellObjectDto, "name">): Simulation.Cell =>
    cells.create({ objects: [cells.object({ name: "robot", mechanism: robot }), cells.object({ name: "object", ...object })] });

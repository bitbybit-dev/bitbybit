import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type * as Resolved from "../api/resolved-inputs";
import { turnAbout, turnedBy } from "../kinematics/geometry";
import { FULL_TURN } from "../kinematics/kinematics.constants";
import { givenShape } from "../mechanisms/shapes";
import { frameAt, DOWN, ENDS, FRONT, LEFT, UP } from "../robots/robot-frames";
import { box, disc, middle, middleOf, mountOn, raised, ring, shapeOf, standingAt } from "../tools/bodies";
import type { Raising } from "../tools/tools-types";
import { STEEL } from "../tools/tools.constants";
import type { PedestalSizes, TableSizes } from "./cell-types";
import { FEET, GRIP, PAINT, PART, PEDESTAL, PLATE, TABLE, TOP } from "./cells.constants";
import { spreadOut } from "./rack";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";

const upAt = (x: number, y: number, z: number): Base.Frame => frameAt([x, y, z], UP, FRONT);

export const table = ({ length, width, height }: TableSizes, rows: number, columns: number): Simulation.Mechanism => {
    const link = "table";
    const { top, corner, rounding, leg, inset, beam, beamGap, beamWidth, most, foot, mark } = TABLE;
    const size = Math.min(length, width);
    const [thick, wide] = [Math.min(top * size, height / 2), leg * size];
    const under = height - thick;
    const high = Math.min(beam * size, under * most.beam);
    const edges: Raising = { cornerRadius: corner * size, rounding: rounding * size };
    const [out, side] = [width / 2 - inset * size - wide / 2, length / 2 - inset * size - wide / 2];
    const feet = Math.min(foot.height * size, under * most.foot);
    const corners = ENDS.flatMap(x => ENDS.map(y => [x * out, y * side] as const));
    const rail = { rounding: rounding * size };
    const beamHeight = under - Math.min(beamGap * size, under * most.beamGap) - high / 2;
    const across = box(middleOf(high), middleOf(wide * beamWidth));
    const apart = 2 * Math.min(length / columns, width / rows);
    const places = spreadOut(rows, -width / rows).flatMap(x => spreadOut(columns, length / columns).map(y => upAt(x, y, height)));
    return {
        joints: [],
        links: [{
            name: link,
            ...shapeOf([
                raised(PLATE, box(middleOf(width), middleOf(length)), thick, { ...edges, frames: [standingAt(under)] }),
                raised(PAINT, box(middleOf(wide), middleOf(wide)), under - feet, { ...edges, cornerRadius: corner * size / 2, frames: corners.map(([x, y]) => upAt(x, y, feet)) }),
                disc(FEET, foot.radius * size, [0, feet], { segments: 24, frames: corners.map(([x, y]) => upAt(x, y, 0)) }),
                raised(PAINT, across.map(([x, y]): Base.Point2 => [y, x]), 2 * side - wide, { ...rail, frames: ENDS.map(end => frameAt([end * out, wide / 2 - side, beamHeight], LEFT, FRONT)) }),
                raised(PAINT, across.map(([x, y]): Base.Point2 => [y, x]), 2 * out - wide, { ...rail, frames: ENDS.map(end => frameAt([wide / 2 - out, end * side, beamHeight], FRONT, LEFT)) }),
                ...(places.length === 1 ? [] : [
                    disc(PAINT, mark.dot * apart, [0, mark.height * size], { segments: 24, frames: places }),
                    ring(PAINT, [mark.inner * apart, mark.outer * apart], [0, mark.height * size], { frames: places }),
                ]),
            ]),
        }],
        connectors: [mountOn(link), ...places.map((frame, at): Simulation.MechanismConnector => ({ name: `place ${at + 1}`, link, frame }))],
    };
};

export const pedestal = ({ width, height }: PedestalSizes): Simulation.Mechanism => {
    const link = "pedestal";
    const { plate, most, corner, rounding, column, rib, bolt, segments } = PEDESTAL;
    const thick = Math.min(plate * width, most * height);
    const edges: Raising = { cornerRadius: corner * width, rounding: Math.min(rounding * width, thick / 2) };
    const [radius, reach] = [column * width / 2, rib.out * width];
    const between = height - 2 * thick;
    const ribbed = rib.thickness * width;
    const ribs = Array.from({ length: rib.count }, (_, at) => turnAbout(UP, FULL_TURN * (at + 1 / 2) / rib.count)).map(turn => {
        const [out, side] = [turnedBy(turn, FRONT), turnedBy(turn, LEFT)];
        return frameAt([out[0] * radius / 2 - side[0] * ribbed / 2, out[1] * radius / 2 - side[1] * ribbed / 2, thick], side, UP);
    });
    const bolts = ENDS.flatMap(x => ENDS.map(y => upAt(x * bolt.across * width, y * bolt.across * width, thick)));
    return {
        joints: [],
        links: [{
            name: link,
            ...shapeOf([
                raised(PLATE, box(middleOf(width), middleOf(width)), thick, { ...edges, frames: [standingAt(0), standingAt(height - thick)] }),
                disc(PAINT, radius, [thick, height - thick], { segments }),
                raised(PAINT, [[0, 0], [between * rib.up, 0], [between * rib.up, radius / 2], [0, reach - radius / 2]], ribbed, { rounding: ribbed * rib.rounding, frames: ribs }),
                disc(STEEL, bolt.radius * width, [0, Math.min(bolt.height * width, between / 2)], { segments: 6, frames: bolts }),
            ]),
        }],
        connectors: [mountOn(link), { name: TOP, link, frame: standingAt(height) }],
    };
};

export const part = (given: Resolved.Simulation.CellPartDto): Simulation.Mechanism => {
    const link = "part";
    const { length, width, height, gripDepth, mass, color } = given;
    const own = givenShape(given, OWN_FRAME);
    const edge = PART.corner * Math.min(length, width, height);
    const shape = own !== undefined
        ? { shape: own }
        : shapeOf([raised({ ...PART.look, color }, box(middleOf(length), middleOf(width)), height, { cornerRadius: edge, rounding: edge })]);
    return {
        joints: [],
        links: [{ name: link, ...middle(mass, height), ...shape }],
        connectors: [mountOn(link), { name: GRIP, link, frame: frameAt([0, 0, height - gripDepth], DOWN, FRONT), width }, { name: TOP, link, frame: standingAt(height) }],
    };
};

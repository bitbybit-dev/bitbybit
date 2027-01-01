import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { HALF_TURN, QUARTER_TURN } from "../kinematics/kinematics.constants";
import { frameAt, DOWN, ENDS, FRONT, LEFT, UP } from "../robots/robot-frames";
import { aroundUp, box, disc, fitting, middleOf, mountOn, raised, shapeOf } from "../tools/bodies";
import type { Body } from "../tools/tools-types";
import { ACCENT, ALUMINIUM, STEEL } from "../tools/tools.constants";
import type { RackSizes } from "./cell-types";
import { FEET, PAINT, PLATE, RACK } from "./cells.constants";

const LINK = "rack";

export const spreadOut = (count: number, apart: number): number[] => Array.from({ length: count }, (_, at) => (at - (count - 1) / 2) * apart);

const forkOutline = ({ opening, reach, arm }: RackSizes): Base.Point2[] => {
    const inner = opening / 2;
    const outer = inner + arm;
    const front = inner * (1 + RACK.tip);
    const chamfer = arm * RACK.chamfer;
    const slot = Array.from({ length: RACK.arc + 1 }, (_, at) => aroundUp(inner, QUARTER_TURN + HALF_TURN * at / RACK.arc));
    return [[front, inner + chamfer], ...slot, [front, -inner - chamfer], [front, -outer + chamfer], [front - chamfer, -outer], [-reach, -outer], [-reach, outer], [front - chamfer, outer], [front, outer - chamfer]];
};

const postBodies = (sizes: RackSizes, across: number): Body[] => {
    const { height, reach, beam, post, foot } = sizes;
    const { bolt, footHeight, corner, rounding, cap, above } = RACK;
    const behind = -reach - beam - post / 2;
    const thick = footHeight * foot;
    const rounded = { cornerRadius: corner * post, rounding: rounding * post };
    const top = height + above * beam;
    const bolts = ENDS.flatMap(out => ENDS.map(side => frameAt([behind + out * bolt.across * foot, across + side * bolt.across * foot, thick], UP, FRONT)));
    return [
        raised(PLATE, box(middleOf(foot), middleOf(foot)), thick, { ...rounded, frames: [frameAt([behind, across, 0], UP, FRONT)] }),
        raised(PAINT, box(middleOf(post), middleOf(post)), top - thick, { ...rounded, frames: [frameAt([behind, across, thick], UP, FRONT)] }),
        raised(FEET, box(middleOf(post), middleOf(post)), cap * post, { ...rounded, frames: [frameAt([behind, across, top], UP, FRONT)] }),
        disc(STEEL, bolt.radius * foot, [0, bolt.height * foot], { segments: 6, frames: bolts }),
    ];
};

export const toolRack = (sizes: RackSizes, count: number, fits: string | undefined): Simulation.Mechanism => {
    const { spacing, height, opening, reach, arm, thickness, beam, post } = sizes;
    const { postsApart, plate, rib, corner, rounding } = RACK;
    const places = spreadOut(count, spacing);
    const long = (count - 1) * spacing + opening + 2 * arm + 2 * post;
    const posts = Math.max(ENDS.length, Math.min(Math.ceil(long / (postsApart * post)), count) + 1);
    const forks = places.map(across => frameAt([0, across, height - thickness / 2], UP, FRONT));
    const face = -reach;
    const signs = places.map(across => frameAt([face, across, height + beam * (1 / 2 - plate.height)], FRONT, LEFT));
    const [ribbed, deep, high] = [arm * rib.thickness, reach * rib.deep, beam * rib.high - thickness / 2];
    const ribs = places.flatMap(across => ENDS.map(end => frameAt([face, across + end * (opening + arm) / 2 - ribbed / 2, height - thickness / 2], LEFT, FRONT)));
    return {
        joints: [],
        links: [{
            name: LINK,
            ...shapeOf([
                ...spreadOut(posts, (long - post) / (posts - 1)).flatMap(across => postBodies(sizes, across)),
                raised(PAINT, box(middleOf(beam), middleOf(beam)), long, { cornerRadius: corner * beam, rounding: rounding * beam, frames: [frameAt([face - beam / 2, -long / 2, height], LEFT, FRONT)] }),
                raised(ALUMINIUM, forkOutline(sizes), thickness, { rounding: rounding * thickness, frames: forks }),
                raised(ALUMINIUM, [[0, 0], [deep, 0], [0, high]], ribbed, { rounding: rounding * ribbed, frames: ribs }),
                raised(ACCENT, box(middleOf(opening * plate.width), middleOf(beam * plate.height)), beam * plate.thickness, { cornerRadius: corner * beam * plate.height, frames: signs }),
            ]),
        }],
        connectors: [
            mountOn(LINK),
            ...places.map((across, at): Simulation.MechanismConnector => ({ name: `place ${at + 1}`, link: LINK, frame: frameAt([0, across, height], DOWN, FRONT), sideways: true, ...fitting(fits) })),
        ],
    };
};

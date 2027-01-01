import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { along, base, summed, times, turnAbout, turnedBy } from "../kinematics/geometry";
import { QUARTER_TURN } from "../kinematics/kinematics.constants";
import { ENDS, frameAt, LEFT, SIDEWAYS, UP } from "../robots/robot-frames";
import { box, disc, facingLeft, fitting, middleOf, mountOn, raised, ring, shapeOf, turned } from "./bodies";
import type { Body, ToolSizes } from "./tools-types";
import { ACCENT, ALUMINIUM, ANODISED, DARK_STEEL, HOLDER, SPINDLE, STEEL } from "./tools.constants";

const BODY = "spindle body";
const ROTOR = "spindle rotor";

const bodyProfile = (length: number, diameter: number): Base.Point2[] => {
    const { body: { from, to, grooves, groove, deep }, nose } = SPINDLE;
    const radius = diameter / 2;
    const cooled = grooves.flatMap((at): Base.Point2[] => {
        const [start, end] = [(at - groove) * length, (at + groove) * length];
        return [[radius, start], [radius - deep * diameter, start], [radius - deep * diameter, end], [radius, end]];
    });
    return [[0, from * length], [radius, from * length], ...cooled, [radius, to * length], [nose.radius * diameter, nose.to * length], [0, nose.to * length]];
};

const shaftProfile = (length: number, diameter: number): Base.Point2[] => {
    const { nose, shaft, socket } = SPINDLE;
    const [start, end] = [nose.to * length, length / 2];
    const bottom = end - socket.depth * length;
    return [[0, start], [shaft * diameter, start], [shaft * diameter, end], [socket.radius * diameter, end], [socket.tip * diameter, bottom], [0, bottom]];
};

export const spindle = ({ length, diameter, angle, mass }: ToolSizes<"length" | "diameter" | "angle">, fits: string): Simulation.Mechanism => {
    const { plate, gap, collar, cheek, body, cap, plug, ring: front, shaft, bolt, rounding } = SPINDLE;
    const axis = turnedBy(turnAbout(LEFT, angle), UP);
    const upwards = turnedBy(turnAbout(LEFT, angle - QUARTER_TURN), UP);
    const rounded = { rounding: rounding * diameter };
    const height = (plate.thickness + gap) * diameter + (length * along(axis, UP) + diameter * along(upwards, UP)) / 2;
    const onAxis = (at: number): Base.Point3 => summed([0, 0, height], times(axis, at));
    const standingOn = (at: number, direction: Base.Vector3 = LEFT): Base.Frame => frameAt(onAxis(at), axis, direction);
    const [side, reach, middle] = [collar.side * diameter, collar.share * length, collar.at * length];
    const corners = ENDS.flatMap(end => ENDS.map(over => summed(onAxis(middle + end * reach / 2), times(upwards, over * cheek.over * side))));
    const foot = cheek.foot * plate.side * diameter;
    const outline = base.polyline.convexHull2d({ points: [...corners.map(([x, , z]): Base.Point2 => [z, x]), [plate.thickness * diameter / 2, -foot], [plate.thickness * diameter / 2, foot]] });
    const thickness = (cheek.out + cheek.in) * diameter;
    const bolts = SIDEWAYS.flatMap(normal => ENDS.map(end => frameAt(summed(onAxis(middle + end * bolt.along * length), times(normal, side / 2 + cheek.out * diameter)), normal, axis)));
    const bodies: Body[] = [
        raised(ALUMINIUM, box(middleOf(plate.side * diameter), middleOf(plate.side * diameter)), plate.thickness * diameter, { cornerRadius: plate.corner * diameter, ...rounded }),
        raised(ALUMINIUM, outline, thickness, { cornerRadius: cheek.corner * diameter, ...rounded, frames: [facingLeft(side / 2 - cheek.in * diameter), facingLeft(-side / 2 - cheek.out * diameter)] }),
        raised(ALUMINIUM, box(middleOf(side), middleOf(side)), reach, { cornerRadius: collar.corner * diameter, ...rounded, frames: [standingOn(middle - reach / 2)] }),
        turned(ANODISED, bodyProfile(length, diameter), { ...rounded, frames: [standingOn(0)] }),
        disc(ACCENT, cap * diameter, [-length / 2, body.from * length], { ...rounded, frames: [standingOn(0)] }),
        disc(DARK_STEEL, plug.radius * diameter, [-plug.length * diameter, 0], { ...rounded, segments: 24, frames: [frameAt(summed(onAxis(-length / 2), times(upwards, plug.across * diameter)), axis, LEFT)] }),
        ring(STEEL, [shaft * diameter, front.radius * diameter], [front.from * length, front.to * length], { ...rounded, frames: [standingOn(0)] }),
        disc(DARK_STEEL, bolt.radius * diameter, [0, bolt.height * diameter], { segments: 6, frames: bolts }),
    ];
    return {
        joints: [{ name: "spindle turn", type: "revolute", parent: BODY, child: ROTOR, frame: standingOn(length / 2), passive: true }],
        links: [
            { name: BODY, mass, center: [0, 0, height], ...shapeOf(bodies) },
            { name: ROTOR, ...shapeOf([turned(STEEL, shaftProfile(length, diameter), { ...rounded, frames: [standingOn(0)] })]) },
        ],
        connectors: [mountOn(BODY), { name: HOLDER, link: ROTOR, frame: standingOn(length / 2, upwards), ...fitting(fits) }],
    };
};

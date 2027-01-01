import type * as Inputs from "../../../inputs";
import type { FrameAim } from "../helper-types";
import type { FrameAxes } from "./frame-axes";
import { vectorToLocal, vectorToWorld } from "./frame-axes";
import { degreesOf, radiansOf } from "./scalars";
import { add3, dot3, length2, scale3, subtract3 } from "./vectors";

const UPRIGHT = 1e-12;

export const aimedAxes = (axes: FrameAxes, { turn, tilt, distance }: FrameAim): FrameAxes => {
    const [turned, tilted] = [radiansOf(turn), radiansOf(tilt)];
    const [across, onwards] = [Math.sin(turned), Math.cos(turned)];
    const [down, level] = [Math.sin(tilted), Math.cos(tilted)];
    const z = vectorToWorld(axes, [level * across, -down, level * onwards]);
    return {
        origin: add3(axes.origin, scale3(z, distance)),
        x: vectorToWorld(axes, [onwards, 0, -across]),
        y: vectorToWorld(axes, [down * across, level, down * onwards]),
        z,
    };
};

export const aimBetween = (axes: FrameAxes, origin: Inputs.Base.Point3, normal: Inputs.Base.Vector3): FrameAim => {
    const [across, up, onwards] = vectorToLocal(axes, normal);
    const level = length2([across, onwards]);
    return {
        turn: level > UPRIGHT ? degreesOf(Math.atan2(across, onwards)) : 0,
        tilt: degreesOf(Math.atan2(-up, level)),
        distance: dot3(subtract3(origin, axes.origin), normal),
    };
};

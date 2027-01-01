import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type * as Resolved from "../api/resolved-inputs";
import { base, times } from "../kinematics/geometry";
import { givenShape } from "../mechanisms/shapes";
import { loadMessage } from "../mechanisms/wording";
import type { RobotModel } from "../robots/model-types";
import { mountOn, pointOn, tidyNumber } from "./bodies";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";

const TOOL = "tool body";
const HALF = 0.5;

export const ownTool = (given: Resolved.Simulation.CreateToolDto): Simulation.Mechanism => {
    const { toolPoint, mass, center, holds } = given;
    const shape = givenShape(given, OWN_FRAME);
    return {
        joints: [],
        links: [{ name: TOOL, mass, center: center ?? times(toolPoint.origin, HALF), ...(shape === undefined ? {} : { shape }) }],
        connectors: [mountOn(TOOL), { ...pointOn(TOOL, toolPoint), ...(holds ? { holds } : {}) }],
    };
};

export const toolPointAt = (origin: Base.Point3, angles: Base.Vector3): Base.Frame =>
    base.frame.fromQuaternion({ origin, quaternion: base.transforms.quaternionFromEuler({ angles }) });

export const loadOf = (robot: RobotModel | undefined, { links = [] }: Simulation.Mechanism): Simulation.ToolLoad => {
    const mass = tidyNumber(base.vector.sum({ vector: links.map(({ mass: own = 0 }) => own) }));
    if (robot === undefined) {
        return { mass, message: loadMessage(mass) };
    }
    const { payload, model } = robot;
    const left = tidyNumber(payload - mass);
    return { mass, payload, left, message: loadMessage(mass, { payload, left, model }) };
};

import type { Base } from "@bitbybit-dev/base";
import { isFiniteNumber } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type * as Resolved from "../api/resolved-inputs";
import { lengthOf, times } from "../kinematics/geometry";
import { checkAbove, checkPoint, refuseInputs, say } from "../mechanisms/check-values";
import type { Issues } from "../mechanisms/mechanism-types";
import { givenScene, momentIn, momentOf, refuseMotion, refuseValues } from "./given-scene";
import { physicsModel } from "./mjcf";
import { physicalScene } from "./physical-scene";
import type { BuiltScene, GivenScene, PhysicalScene, PhysicsSetup } from "./physics-types";
import { checkPushes, ownPush, refuseUnknownLink } from "./pushes";
import type { KnownShapes } from "./shape-facts";
import { startedScene } from "./started-scene";

type Given = Partial<Resolved.Simulation.LivePhysicsDto> & Pick<Resolved.Simulation.PhysicsTextDto, "scene" | "gravity" | "density">;

const UP: Base.Vector3 = [0, 1, 0];

const upAgainst = (gravity: Base.Vector3): Base.Vector3 => {
    const pull = lengthOf(gravity);
    return pull === 0 ? UP : times(gravity, -1 / pull);
};

export const physicsSetup = ({ scene, motion, values, gravity, density, floor = false, floorHeight = 0, pushes = [] }: Given): PhysicsSetup => {
    const issues: Issues = [];
    checkPoint(issues, gravity, "gravity", "a direction with the strength of the pull");
    checkAbove(issues, density, "density");
    if (!isFiniteNumber(floorHeight)) {
        say(issues, "floorHeight", "must be a finite number");
    }
    checkPushes(issues, pushes);
    refuseInputs(issues);
    const given = givenScene(scene);
    pushes.forEach((push, at) => { refuseUnknownLink(given, push, `pushes[${at}].link`); });
    if (values !== undefined) {
        refuseValues(given, values);
    }
    if (motion !== undefined) {
        refuseMotion(given, motion);
    }
    return { given, start: momentIn(given, momentOf(given, values), motion, 0), motion, pushes: pushes.map(ownPush), density, asked: { gravity, floor: floor ? { up: upAgainst(gravity), height: floorHeight } : undefined } };
};

export const shapesIn = ({ pieces }: GivenScene): Simulation.LinkShape[] =>
    [...pieces.values()].flatMap(({ mechanism: { links = [] } }) => links.flatMap(({ shape, addOns = [], contact = [] }) => [...(shape === undefined ? [] : [shape]), ...addOns, ...contact]));

export const sceneOf = ({ given, density }: PhysicsSetup, shapes: KnownShapes): PhysicalScene => physicalScene(given, shape => shapes.of(shape), density);

export const builtScene = (setup: PhysicsSetup, shapes: KnownShapes): BuiltScene => {
    const started = startedScene(sceneOf(setup, shapes), setup.start, setup.motion, setup.asked);
    return { started, model: physicsModel(started) };
};

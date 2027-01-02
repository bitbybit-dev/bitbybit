import type { Simulation } from "../api/inputs/simulation-inputs";
import { nameIn } from "../cells/cell-pose";
import { isTurning } from "./motors";
import { isMoving } from "./physical-scene";
import type { LinkBody, Motor, MotorNeed, PhysicalScene, SceneNode } from "./physics-types";
import { SAME_SHARE } from "./physics.constants";

type Load = Simulation.MotorLoad;

const nameOf = ({ isAlone, nodes }: PhysicalScene, { object, node }: Motor): string => {
    const { name } = nodes[node]!.joint!.axes;
    return isAlone ? name : nameIn(object, name);
};

export const greater = (most: MotorNeed, force: number, time: number): MotorNeed => (Math.abs(force) > Math.abs(most.force) * (1 + SAME_SHARE) ? { force, time } : most);

export const motorLoads = (scene: PhysicalScene, motors: readonly Motor[], needs: readonly MotorNeed[]): Load[] => {
    const loads = motors.map((motor, at): Load => {
        const { kind, force: limit, node } = motor;
        const [most, { time }] = [Math.abs(needs[at]!.force), needs[at]!];
        const isOneOfSeveral = motors.some(other => other !== motor && other.node === node);
        return { joint: nameOf(scene, motor), ...(isOneOfSeveral ? { value: kind } : {}), turns: isTurning(kind), most, time, ...(limit === undefined ? {} : { limit, share: most / limit }) };
    });
    return loads.flatMap((load, at) => {
        const { node } = motors[at]!;
        if (scene.nodes[node]!.joint!.axes.type !== "ball") {
            return [load];
        }
        const together = loads.filter((_, other) => motors[other]!.node === node);
        const { joint, turns, most, time, limit, share } = together.reduce((worst, other) => (other.most > worst.most ? other : worst));
        return together[0] === load ? [{ joint, turns, most, time, ...(limit === undefined ? {} : { limit, share }) }] : [];
    });
};

const isCarried = (scene: Pick<PhysicalScene, "nodes">, { joint, parent }: SceneNode): boolean => isMoving(joint) || (parent !== undefined && isCarried(scene, scene.nodes[parent]!));

const carriedWith = (scene: PhysicalScene, isMeant: (body: LinkBody) => boolean): string[] => scene.nodes.flatMap(node => (node.body !== undefined && isMeant(node.body) && isCarried(scene, node) ? [node.name] : []));

export const estimatedLinks = (scene: PhysicalScene): string[] => carriedWith(scene, ({ isEstimated }) => isEstimated);

export const lostToWeight = (scene: PhysicalScene): string[] => carriedWith(scene, ({ lacksWeight }) => lacksWeight);

export const lostLinks = (scene: PhysicalScene): string[] => {
    const unweighed = lostToWeight(scene);
    return scene.nodes.flatMap(({ name, body }) => (body !== undefined && (body.lacksTouch || unweighed.includes(name)) ? [name] : []));
};

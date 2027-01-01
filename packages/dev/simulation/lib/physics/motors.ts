import type { Base } from "@bitbybit-dev/base";
import { distanceOf, inRadians, placedPoint } from "../kinematics/geometry";
import type { JointValueName } from "../mechanisms/mechanism-types";
import { ANGLES } from "../mechanisms/mechanisms.constants";
import type { DrivenPart, DrivenValue, Motor, NodePlaces, PhysicalScene, SceneNode, SceneValue, ValueField } from "./physics-types";
import { STEP, USUAL_GIVE, USUAL_RATE } from "./physics.constants";
import { isDetached } from "./physical-scene";
import { heaviness } from "./value-fields";

const RADIANS_IN_A_DEGREE = inRadians(1);
const USUAL_STIFFNESS = (2 * Math.PI * USUAL_RATE) ** 2;

export const isTurning = (kind: JointValueName): boolean => ANGLES.has(kind);

export const standardOf = (kind: JointValueName, perMeter: number): number => (isTurning(kind) ? RADIANS_IN_A_DEGREE : 1 / perMeter);

const childrenOf = (nodes: readonly SceneNode[]): number[][] => {
    const children = nodes.map((): number[] => []);
    nodes.forEach(({ parent }, at) => {
        if (parent !== undefined) {
            children[parent]!.push(at);
        }
    });
    return children;
};

const jointOrigin = ({ nodes }: PhysicalScene, places: NodePlaces, at: number): Base.Point3 | undefined => {
    const { joint, relative } = nodes[at]!;
    return joint === undefined ? undefined : placedPoint(places[relative!]!, joint.axes.axes.origin);
};

const stretchedOut = (scene: PhysicalScene, places: NodePlaces, children: readonly (readonly number[])[], at: number, from: Base.Point3, way: number, isTurn: boolean): number => {
    const { body } = scene.nodes[at]!;
    const own = body === undefined ? 0 : body.mass * (isTurn ? (way + distanceOf(from, placedPoint(places[at]!, body.center))) ** 2 + Math.max(body.inertia.xx, body.inertia.yy, body.inertia.zz) / body.mass : 1);
    return children[at]!.reduce((sum, child) => {
        const origin = jointOrigin(scene, places, child);
        return sum + (origin === undefined ? stretchedOut(scene, places, children, child, from, way, isTurn) : stretchedOut(scene, places, children, child, origin, way + distanceOf(from, origin), isTurn));
    }, own);
};

const drivenOf = ({ pieces, nodes }: PhysicalScene): DrivenValue[] => [...pieces.values()].flatMap(piece => piece.own.values.flatMap((own, value) => {
    const node = nodes.findIndex(({ piece: { name }, joint }) => name === piece.name && joint?.axes.name === own.joint);
    return own.isPassive || isDetached(nodes[node]!.joint) ? [] : [{ object: piece.name, value, own, node }];
}));

export const drivenParts = ({ nodes, perMeter }: PhysicalScene, { object, value }: SceneValue, kind: JointValueName): DrivenPart[] => nodes.flatMap(({ piece, joint }, node) => {
    if (joint === undefined || piece.name !== object) {
        return [];
    }
    const { step: { firstValue, values } } = joint;
    return values.flatMap(({ part }, along) => {
        const { source, ratio } = piece.own.model.follows[firstValue + along]!;
        const isTurn = part !== "slide";
        return source === value ? [{ node, isTurn, pace: ratio * standardOf(isTurn ? "angle" : "offset", perMeter) / standardOf(kind, perMeter) }] : [];
    });
});

const stretchedFor = (scene: PhysicalScene, places: NodePlaces, children: readonly (readonly number[])[], driven: SceneValue, kind: JointValueName): number =>
    drivenParts(scene, driven, kind).reduce((sum, { node, isTurn, pace }) => sum + pace ** 2 * stretchedOut(scene, places, children, node, jointOrigin(scene, places, node)!, 0, isTurn) / (isTurn ? scene.perMeter ** 2 : 1), 0);

export const motorsOf = (scene: PhysicalScene, places: NodePlaces, fields: readonly (readonly ValueField[])[]): Motor[] => {
    const children = childrenOf(scene.nodes);
    const given = new Map([...scene.pieces.values()].map(({ name, mechanism }) => [name, new Map(mechanism.joints.map(joint => [joint.name, joint]))]));
    return drivenOf(scene).map(({ object, value, own, node }): Motor => {
        const standard = standardOf(own.kind, scene.perMeter);
        const now = heaviness(scene, places, fields, { object, value }) / (scene.perMeter * standard) ** 2;
        const { force, give } = given.get(object)!.get(own.joint)!.motor ?? {};
        const held = give === undefined ? (isTurning(own.kind) ? USUAL_GIVE.turn * standard : USUAL_GIVE.slide) : give * standard;
        const stiffness = force === undefined ? USUAL_STIFFNESS * Math.max(stretchedFor(scene, places, children, { object, value }, own.kind), 2 * now) : force / held;
        const pulled = stiffness * STEP ** 2;
        const armature = 2 * (pulled + Math.sqrt(pulled * (pulled + now)));
        return { object, value, node, kind: own.kind, force, stiffness, armature, damping: armature / STEP };
    });
};

import type { Base } from "@bitbybit-dev/base";
import type { CellPiece, CellPieces } from "../cells/cell-types";
import { AT_REST, placeAfter } from "../kinematics/geometry";
import { GROUND } from "../kinematics/kinematics.constants";
import type { LinkPlace } from "../kinematics/kinematics-types";
import { linkPlace } from "../kinematics/tree";
import { linkName } from "./given-scene";
import { linkBodies } from "./link-bodies";
import { placeBack } from "./places";
import type { CarryingJoint, GivenScene, NodePlaces, PhysicalScene, PlacedPieces, SceneNode, ShapeSource } from "./physics-types";

const holdersFirst = (pieces: CellPieces): CellPiece[] => {
    const ordered = new Set<CellPiece>();
    const add = (piece: CellPiece): void => {
        if (!ordered.has(piece)) {
            if (piece.starts !== undefined) {
                add(pieces.get(piece.starts.on)!);
            }
            ordered.add(piece);
        }
    };
    pieces.forEach(add);
    return [...ordered];
};

const carriersOf = ({ own: { joints, model: { tree } } }: CellPiece): CarryingJoint[] =>
    tree.steps.map(step => ({ step, axes: joints.find(({ child, closesLoop }) => child === step.joint.child && !closesLoop)! }));

export const isDetached = (joint: CarryingJoint | undefined): boolean => joint?.axes.type === "free";

export const isMoving = (joint: CarryingJoint | undefined): joint is CarryingJoint => joint !== undefined && joint.step.values.length > 0;

export const middleOf = ({ joint, body }: SceneNode): Base.Point3 => (isDetached(joint) && body !== undefined ? body.center : AT_REST.move);

export const physicalScene = (given: GivenScene, shapes: ShapeSource, density: number): PhysicalScene => {
    const nodes: SceneNode[] = [];
    const nodeOf = new Map<string, number[]>();
    const groundOf = new Map<string, number>();
    const add = (node: Omit<SceneNode, "root">): number => {
        nodes.push({ ...node, root: node.parent === undefined ? nodes.length : nodes[node.parent]!.root });
        return nodes.length - 1;
    };
    holdersFirst(given.pieces).forEach(piece => {
        const { name, own, mechanism, starts } = piece;
        const bodies = linkBodies(mechanism, own, shapes, density, given.perMeter);
        const holder = starts === undefined ? undefined : given.pieces.get(starts.on)!;
        const carrier = holder === undefined ? undefined : nodeOf.get(holder.name)![holder.own.connectors.find(({ name: at }) => at === starts!.place)!.link]!;
        const at: number[] = [];
        const ground = add({ piece, link: GROUND, name, parent: carrier, relative: carrier, joint: undefined, body: undefined });
        groundOf.set(name, ground);
        const placed = (link: number): number => (link === GROUND ? ground : at[link]!);
        const named = (link: number): string => linkName(given, name, own.links[link]!);
        const carriers = carriersOf(piece);
        const carried = new Set(carriers.map(({ step }) => step.joint.child));
        own.links.forEach((_, link) => {
            if (!carried.has(link)) {
                at[link] = add({ piece, link, name: named(link), parent: ground, relative: ground, joint: undefined, body: bodies[link]! });
            }
        });
        carriers.forEach(joint => {
            const { parent, child } = joint.step.joint;
            at[child] = add({ piece, link: child, name: named(child), parent: isDetached(joint) ? undefined : placed(parent), relative: placed(parent), joint, body: bodies[child]! });
        });
        nodeOf.set(name, at);
    });
    return { ...given, nodes, nodeOf, groundOf };
};

export const placesOf = ({ nodes }: PhysicalScene, placed: PlacedPieces): LinkPlace[] => nodes.map(({ piece, link }) => linkPlace(placed.get(piece.name)!.placement, link));

export const relativePlace = ({ nodes }: PhysicalScene, places: NodePlaces, at: number): LinkPlace => {
    const { relative } = nodes[at]!;
    return relative === undefined ? places[at]! : placeAfter(placeBack(places[relative]!), places[at]!);
};

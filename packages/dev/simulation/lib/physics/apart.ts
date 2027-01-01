import type { Base } from "@bitbybit-dev/base";
import type { CellPiece } from "../cells/cell-types";
import { base, placeMatrix, placedPoint } from "../kinematics/geometry";
import type { LinkPlace } from "../kinematics/kinematics-types";
import { cornersOf } from "./contact-pieces";
import { isDetached, isMoving } from "./physical-scene";
import type { LinkBody, NodePlaces, PhysicalScene, SceneFloor, SceneNode } from "./physics-types";
import { OVERLAP_SHARE, WORLD } from "./physics.constants";

const { mesh, point, transforms, vector } = base;

const heldBy = (nodes: readonly SceneNode[], at: number): number => {
    const { parent, joint } = nodes[at]!;
    return parent === undefined || isMoving(joint) ? at : heldBy(nodes, parent);
};

const skippedPairs = (members: readonly number[], isSkipped: (first: number, second: number) => boolean): [number, number][] =>
    members.flatMap((first, at) => members.slice(at + 1).flatMap((second): [number, number][] => (isSkipped(first, second) ? [[first, second]] : [])));

const shrunk = (piece: Base.IndexedMesh): Base.IndexedMesh => {
    const { center } = point.boundingBoxOfPoints({ points: cornersOf(piece) });
    const share = 1 - OVERLAP_SHARE;
    return mesh.transformMesh({ mesh: piece, transformation: transforms.scaleCenterXYZ({ center, scaleXyz: [share, share, share] }) });
};

class SolidNodes {
    private readonly whole = new Map<number, Base.PreparedMesh>();
    private readonly smaller = new Map<number, Base.PreparedMesh>();

    constructor(private readonly nodes: readonly SceneNode[], private readonly places: NodePlaces) { }

    areNear(first: number, second: number, margin: number): boolean {
        return this.isWithin([first, second].map(at => this.prepared(this.whole, at, piece => piece)), [first, second], margin);
    }

    areOverlapping(first: number, second: number): boolean {
        return this.isWithin([first, second].map(at => this.prepared(this.smaller, at, shrunk)), [first, second], 0);
    }

    private prepared(known: Map<number, Base.PreparedMesh>, at: number, shaped: (piece: Base.IndexedMesh) => Base.IndexedMesh): Base.PreparedMesh {
        const made = known.get(at) ?? mesh.prepare({ mesh: mesh.joinMeshes({ meshes: this.nodes[at]!.body!.pieces.map(piece => shaped(piece.mesh)) }) });
        known.set(at, made);
        return made;
    }

    private isWithin(meshes: readonly Base.PreparedMesh[], nodes: readonly number[], within: number): boolean {
        const [transformation1, transformation2] = nodes.map(at => [placeMatrix(this.places[at]!)]);
        return mesh.clearance({ mesh1: meshes[0]!, mesh2: meshes[1]!, transformation1: transformation1!, transformation2: transformation2!, within }) !== undefined;
    }
}

const isHolding = (holder: CellPiece, { starts }: CellPiece): boolean => starts?.on === holder.name;

const isOfOne = ({ piece: first }: SceneNode, { piece: second }: SceneNode): boolean => first.name === second.name || isHolding(first, second) || isHolding(second, first);

export const keptApart = ({ nodes }: PhysicalScene, places: NodePlaces, names: readonly string[], floor: SceneFloor | undefined): [string, string][] => {
    const solid = nodes.flatMap(({ body }, at) => (body === undefined || body.pieces.length === 0 ? [] : [at]));
    const groups = new Map<number, number[]>();
    solid.forEach(at => { groups.set(nodes[at]!.root, [...(groups.get(nodes[at]!.root) ?? []), at]); });
    const size = Math.max(...nodes.map(({ piece }) => piece.own.model.size));
    const shapes = new SolidNodes(nodes, places);
    const pairs = [...groups].flatMap(([root, members]) => {
        const isLoose = isDetached(nodes[root]!.joint);
        return skippedPairs(members, (first, second) => {
            const [holder, other] = [heldBy(nodes, first), heldBy(nodes, second)];
            if (holder === other) {
                return false;
            }
            if (!isOfOne(nodes[first]!, nodes[second]!)) {
                return shapes.areOverlapping(first, second);
            }
            return !isLoose || isJoined(nodes, holder, other) || shapes.areNear(first, second, OVERLAP_SHARE * size);
        });
    });
    const sunk = floor === undefined ? [] : solid.filter(at => !isDetached(nodes[nodes[at]!.root]!.joint) && heldBy(nodes, at) !== nodes[at]!.root && lowestOf(nodes[at]!.body!, places[at]!, floor.up) <= floor.height);
    return [...pairs.map(([first, second]): [string, string] => [names[first]!, names[second]!]), ...sunk.map((at): [string, string] => [WORLD, names[at]!])];
};

const isJoined = (nodes: readonly SceneNode[], first: number, second: number): boolean => [[first, second], [second, first]].some(([at, other]) => {
    const { parent } = nodes[at!]!;
    return parent !== undefined && heldBy(nodes, parent) === other;
});

const lowestOf = ({ pieces }: LinkBody, place: LinkPlace, up: readonly number[]): number =>
    pieces.reduce((lowest, piece) => Math.min(lowest, ...cornersOf(piece.mesh).map(corner => vector.dot({ first: placedPoint(place, corner), second: [...up] }))), Infinity);

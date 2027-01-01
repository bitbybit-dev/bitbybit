import type { Base } from "@bitbybit-dev/base";
import { overlappingBoxPairs2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/polygon-nesting";
import { add3, distance3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { SceneNode, ScenePartOptions } from "./scene-controls-types";
import type { PartOwner, PartPiece, PartRecord } from "./scene-parts-types";
import { PARTS } from "./scene-parts.constants";

const STARS = /\*/g;
const PATTERN_LETTERS = /[.+?^${}()|[\]\\]/g;

const patternOf = (name: string): RegExp => new RegExp(`^${name.replace(PATTERN_LETTERS, "\\$&").replace(STARS, ".*")}$`, "s");

export function partMatcher(meshes: ScenePartOptions["meshes"]): (node: SceneNode) => boolean {
    if (typeof meshes === "function") {
        return meshes;
    }
    const names = new Set(meshes.filter((mesh) => typeof mesh === "string" && !mesh.includes("*")));
    const patterns = meshes.filter((mesh) => typeof mesh === "string").filter((name) => name.includes("*")).map(patternOf);
    const nodes = new Set(meshes.filter((mesh) => typeof mesh !== "string"));
    return (node) => nodes.has(node) || names.has(node.name) || patterns.some((pattern) => pattern.test(node.name));
}

function topMatch(mesh: SceneNode, matches: (node: SceneNode) => boolean): SceneNode {
    let found = mesh;
    for (let node: SceneNode | null = mesh; node; node = node.parent) {
        if (matches(node)) {
            found = node;
        }
    }
    return found;
}

export function ownerOf(mesh: SceneNode, records: readonly PartRecord[]): PartOwner | undefined {
    for (let node: SceneNode | null = mesh; node; node = node.parent) {
        const at = node;
        const record = records.find(({ matches }) => matches(at));
        if (record) {
            return { record, root: topMatch(at, record.matches) };
        }
    }
    return undefined;
}

export function piecesOf(meshes: readonly SceneNode[], record: PartRecord, ownerFor: (mesh: SceneNode) => PartOwner | undefined): PartPiece[] {
    const pieces = new Map<SceneNode, PartPiece>();
    for (const mesh of meshes) {
        const owner = ownerFor(mesh);
        if (owner?.record === record) {
            const piece = pieces.get(owner.root) ?? { roots: [owner.root], meshes: [] };
            piece.meshes.push(mesh);
            pieces.set(owner.root, piece);
        }
    }
    return [...pieces.values()];
}

function grown({ min, max }: Base.BoundingBox): Base.BoundingBox {
    const room = distance3(min, max) * PARTS.touching;
    return { min: subtract3(min, [room, room, room]), max: add3(max, [room, room, room]) };
}

export function joinedPieces(pieces: readonly PartPiece[], boxOf: (piece: PartPiece) => Base.BoundingBox | undefined): PartPiece[] {
    if (pieces.length < 2) {
        return [...pieces];
    }
    const measured = pieces.flatMap((piece) => {
        const box = boxOf(piece);
        return box ? [{ piece, box: grown(box) }] : [];
    });
    const group = measured.map((_, index) => index);
    const leaderOf = (index: number): number => {
        let leader = index;
        while (group[leader] !== leader) {
            leader = group[leader]!;
        }
        return leader;
    };
    for (const [first, second] of overlappingBoxPairs2(measured.map(({ box: { min, max } }) => ({ min: [min[0], min[2]], max: [max[0], max[2]] })))) {
        const [one, other] = [measured[first]!.box, measured[second]!.box];
        if (one.min[1] <= other.max[1] && other.min[1] <= one.max[1]) {
            group[leaderOf(second)] = leaderOf(first);
        }
    }
    const joined = new Map<number, PartPiece>();
    measured.forEach(({ piece }, index) => {
        const leader = leaderOf(index);
        const all = joined.get(leader) ?? { roots: [], meshes: [] };
        all.roots.push(...piece.roots);
        all.meshes.push(...piece.meshes);
        joined.set(leader, all);
    });
    return [...joined.values()];
}

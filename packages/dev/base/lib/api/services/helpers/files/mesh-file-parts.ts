import type * as Inputs from "../../../inputs";
import { hexOfChannels } from "../color/color-forms";
import { linearToSrgb } from "../color/color-space";
import { CHANNEL_MAX } from "../color/css-colors.constants";
import { affineInverse, followedBy, isTransformMatrix, movedPositions } from "../geometry/matrices";
import { POSITION_SIZE } from "../geometry/matrices.constants";
import { isQuaternion, quaternionMatrix, unitQuaternion } from "../geometry/quaternions";
import { isTriple } from "../geometry/frame-axes";
import type { GlbPrimitive, GltfMaterial, GltfNode } from "../helper-types";
import { autoSmoothed } from "../mesh/auto-smooth";
import { movedNormals, movedTriangles } from "../mesh/mesh-moved";
import { glbContentOf, gltfJsonOf, isGlb, rootsOf } from "./glb";
import { primitivesOf } from "./glb-meshes";
import { GLTF_BLENDED, GLTF_PACKED_MESHES, GLTF_TRIANGLE_FAN, GLTF_TRIANGLE_STRIP, GLTF_TRIANGLES, GLTF_Z_UP } from "./glb.constants";
import type { GltfCorners, GltfPlacedNode, GltfWaitingNode, MeshFileLook, MeshFilePart, MeshFilePiece, MeshFileShape } from "./mesh-file-types";
import { isCollada, piecesOfCollada } from "./collada";
import { DEEPEST_NODE } from "./collada.constants";
import { isObj, piecesOfObj } from "./obj";
import { cornerBudget, fannedCorners, pairedCorners, strippedCorners } from "./faces";
import { cornersOfStl, isStl } from "./stl";

type Matrix = Inputs.Base.TransformMatrix;
type Vec3 = Inputs.Base.Vector3;

const TRIANGLE = 3;
const NO_MOVE: Vec3 = [0, 0, 0];
const NO_TURN: Inputs.Base.Quaternion = [0, 0, 0, 1];
const NO_SCALE: Vec3 = [1, 1, 1];

function nodeMatrix({ matrix, translation = NO_MOVE, rotation = NO_TURN, scale = NO_SCALE }: GltfNode): Matrix {
    if (matrix !== undefined && isTransformMatrix(matrix)) {
        return matrix;
    }
    const turn = isQuaternion(rotation) ? unitQuaternion(rotation) : undefined;
    if (matrix !== undefined || turn === undefined || !isTriple(translation) || !isTriple(scale)) {
        throw new Error("The glb's JSON is not glTF: a node's place is not made of finite numbers");
    }
    const [x, y, z] = scale;
    const scaled: Matrix = [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
    return followedBy(followedBy(scaled, quaternionMatrix(turn)), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...translation, 1]);
}

function placedNodes(nodes: readonly GltfNode[], roots: readonly number[]): GltfPlacedNode[] {
    const placed: GltfPlacedNode[] = [];
    const waiting = roots.map((index): GltfWaitingNode => ({ index, names: [], matrix: [...GLTF_Z_UP] }));
    const seen = new Set<number>();
    for (const { index, names: above, matrix: under } of waiting) {
        const node = nodes[index];
        if (node === undefined || seen.has(index)) {
            continue;
        }
        seen.add(index);
        const names = typeof node.name === "string" ? [...above, node.name] : above;
        if (names.length > DEEPEST_NODE) {
            throw new Error(`The glb names its nodes one inside another more than ${DEEPEST_NODE} deep, which is more than is read`);
        }
        const matrix = followedBy(nodeMatrix(node), under);
        placed.push({ node, names, matrix });
        for (const child of node.children ?? []) {
            waiting.push({ index: child, names, matrix });
        }
    }
    return placed;
}

function cornerCountOf({ mode, indices, attributes, isIndexed }: GlbPrimitive): number | undefined {
    const positions = attributes["POSITION"];
    if ((positions === undefined && "POSITION" in attributes) || (indices === undefined && isIndexed)) {
        return undefined;
    }
    const given = positions === undefined ? 0 : indices?.length ?? Math.floor(positions.length / POSITION_SIZE);
    if (mode === GLTF_TRIANGLES) {
        return given - given % TRIANGLE;
    }
    return mode === GLTF_TRIANGLE_FAN || mode === GLTF_TRIANGLE_STRIP ? Math.max(0, given - 2) * TRIANGLE : 0;
}

function trianglesOf({ mode, indices, attributes }: GlbPrimitive): number[] {
    const given = Array.from(indices ?? Array.from({ length: (attributes["POSITION"]?.length ?? 0) / POSITION_SIZE }, (_, at) => at));
    if (mode === GLTF_TRIANGLES) {
        return given.slice(0, given.length - given.length % TRIANGLE);
    }
    const corners = mode === GLTF_TRIANGLE_FAN ? fannedCorners([given.length]) : mode === GLTF_TRIANGLE_STRIP ? strippedCorners(0, given.length) : [];
    return corners.map(at => given[at]!);
}

const areFinite = (numbers: ArrayLike<number>): boolean => Array.prototype.every.call(numbers, Number.isFinite);

const smoothed = (corners: ArrayLike<number>): Inputs.Base.IndexedMesh | undefined => {
    if (!Array.prototype.every.call(corners, corner => Number.isFinite(Math.fround(corner)))) {
        throw new Error("Its points are not finite numbers");
    }
    const mesh = autoSmoothed(corners);
    return mesh.indices.length === 0 ? undefined : mesh;
};

function placedMesh({ matrix, positions, normals, triangles }: Omit<MeshFilePiece, "names" | "look">): Inputs.Base.IndexedMesh | undefined {
    const indices = movedTriangles(matrix, triangles);
    const placed = Array.from(movedPositions(matrix, positions));
    const isShaded = normals?.length === positions.length && areFinite(normals) && affineInverse(matrix) !== undefined;
    if (!isShaded) {
        return smoothed(indices.flatMap(at => placed.slice(at * POSITION_SIZE, (at + 1) * POSITION_SIZE)));
    }
    if (!areFinite(placed)) {
        throw new Error("Its points are not finite numbers");
    }
    return { positions: placed, indices, normals: movedNormals(matrix, normals) };
}

function shapeOf(primitive: GlbPrimitive): MeshFileShape {
    const { POSITION: positions = new Float32Array(), NORMAL: normals } = primitive.attributes;
    const triangles = trianglesOf(primitive);
    const count = positions.length / POSITION_SIZE;
    const stray = triangles.find(at => !(Number.isInteger(at) && at >= 0 && at < count));
    if (stray !== undefined) {
        throw new Error(`A triangle of the glb uses point ${stray} of the ${count} it has, counted from 0`);
    }
    if (count <= triangles.length) {
        return { positions, normals, triangles };
    }
    return pairedCorners({ values: positions, indexes: triangles }, normals?.length === positions.length ? { values: normals, indexes: triangles } : undefined, "glb");
}

const shownChannel = (linear: number): number => Math.round(linearToSrgb(linear) * CHANNEL_MAX);

const shareOf = (factor: unknown): number => (typeof factor === "number" && Number.isFinite(factor) ? Math.min(Math.max(factor, 0), 1) : 1);

function lookOf(material: GltfMaterial | undefined): MeshFileLook | undefined {
    const { baseColorFactor, baseColorTexture, metallicFactor, roughnessFactor } = material?.pbrMetallicRoughness ?? {};
    if (material === undefined || baseColorTexture !== undefined) {
        return undefined;
    }
    const factors: readonly unknown[] = Array.isArray(baseColorFactor) ? baseColorFactor : [];
    const [red, green, blue, alpha] = [shareOf(factors[0]), shareOf(factors[1]), shareOf(factors[2]), shareOf(factors[3])];
    return { color: hexOfChannels([shownChannel(red), shownChannel(green), shownChannel(blue)]), metallic: shareOf(metallicFactor), roughness: shareOf(roughnessFactor), opacity: material.alphaMode === GLTF_BLENDED ? alpha : 1, isTwoSided: material.doubleSided === true };
}

function partsOfGlb(glb: Uint8Array): MeshFilePart[] {
    const content = glbContentOf(glb);
    const { nodes = [], scenes = [], scene = 0, extensionsRequired = [], materials = [] } = gltfJsonOf(content.json);
    const packed = extensionsRequired.map(name => GLTF_PACKED_MESHES.get(name)).find(name => name !== undefined);
    if (packed !== undefined) {
        throw new Error(`The glb's meshes are packed with ${packed} compression, which is not read; save it without`);
    }
    const standing = placedNodes(nodes, scenes[scene]?.nodes ?? rootsOf(nodes));
    const shown = new Set(standing.map(({ node }) => node.mesh));
    const drawn = new Map<number | undefined, GltfCorners[]>();
    for (const primitive of primitivesOf(content, mesh => shown.has(mesh))) {
        const corners = cornerCountOf(primitive);
        if (corners !== 0) {
            const own = drawn.get(primitive.mesh) ?? [];
            drawn.set(primitive.mesh, own);
            own.push({ primitive, corners });
        }
    }
    const spend = cornerBudget(glb.length);
    const placed = standing.flatMap(({ node, names, matrix }) => (drawn.get(node.mesh) ?? []).map(({ primitive, corners }) => {
        if (corners === undefined) {
            throw new Error("The glb's points or triangles cannot be read: they are in another file, or of a kind glTF does not have");
        }
        spend(corners);
        return { primitive, names, matrix };
    }));
    const shapes = new Map<GlbPrimitive, MeshFileShape>();
    return placed.flatMap(({ primitive, names, matrix }): MeshFilePart[] => {
        const shape = shapes.get(primitive) ?? shapeOf(primitive);
        shapes.set(primitive, shape);
        const mesh = placedMesh({ ...shape, matrix });
        return mesh === undefined ? [] : [{ names, look: lookOf(materials[primitive.material ?? -1]), mesh }];
    });
}

function partsOfStl(stl: Uint8Array): MeshFilePart[] {
    const mesh = smoothed(cornersOfStl(stl));
    return mesh === undefined ? [] : [{ names: [], look: undefined, mesh }];
}

function partsOfText(bytes: Uint8Array): MeshFilePart[] | undefined {
    const text = new TextDecoder().decode(bytes);
    const pieces = isCollada(text) ? piecesOfCollada(text) : isObj(text) ? piecesOfObj(text) : undefined;
    return pieces?.flatMap(({ names, look, ...piece }) => {
        const mesh = placedMesh(piece);
        return mesh === undefined ? [] : [{ names, look, mesh }];
    });
}

export function partsOfMeshFile(bytes: Uint8Array): MeshFilePart[] {
    const parts = isGlb(bytes) ? partsOfGlb(bytes) : isStl(bytes) ? partsOfStl(bytes) : partsOfText(bytes) ?? [];
    if (parts.length === 0) {
        throw new Error("The file holds no triangles; it has to be a glb, an STL, a Collada file or an OBJ");
    }
    return parts;
}

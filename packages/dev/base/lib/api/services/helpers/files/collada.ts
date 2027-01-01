import type * as Inputs from "../../../inputs";
import { hexOfChannels } from "../color/color-forms";
import { CHANNEL_MAX } from "../color/css-colors.constants";
import { unitVectorOf } from "../geometry/vectors";
import { followedBy, isTransformMatrix, transposed } from "../geometry/matrices";
import { IDENTITY_MATRIX, POSITION_SIZE } from "../geometry/matrices.constants";
import { quaternionAbout, quaternionMatrix } from "../geometry/quaternions";
import { DEEPEST_NODE, FILE_LOOK, MOST_NODES } from "./collada.constants";
import { cornerBudget, fannedCorners, pairedCorners, strippedCorners } from "./faces";
import { FEWEST_CORNERS_OF_A_FACE } from "./faces.constants";
import type { ColladaDrawing, ColladaFaces, ColladaNode, ColladaStand, CornerValues, FaceCorners, MeshFileLook, MeshFilePiece } from "./mesh-file-types";
import { remembered } from "./svg/svg-memo";
import { xmlElementOf } from "./xml-element";

type Element = Inputs.Text.XmlElement;
type Matrix = Inputs.Base.TransformMatrix;
type Elements = ReadonlyMap<string, Element>;

const FACES = new Set(["triangles", "polylist", "polygons", "tristrips", "trifans"]);
const ROW = 4;

const childrenOf = (element: Element | undefined, name: string): Element[] => element?.children.filter(child => child.name === name) ?? [];

const childAt = (element: Element | undefined, ...path: readonly string[]): Element | undefined =>
    path.reduce<Element | undefined>((at, name) => at?.children.find(child => child.name === name), element);

const allOf = (element: Element, name: string): Element[] => element.children.flatMap(child => [...(child.name === name ? [child] : []), ...allOf(child, name)]);

const numbersOf = (element: Element | undefined): number[] => {
    const numbers = element === undefined || element.text === "" ? [] : element.text.split(/\s+/).map(Number);
    if (!numbers.every(Number.isFinite)) {
        throw new Error(`The Collada file has something else than finite numbers in <${element!.name}>`);
    }
    return numbers;
};

const readOnce = <T>(read: (element: Element) => T): ((element: Element) => T) => {
    const known = new Map<Element, T>();
    return element => remembered(known, element, read);
};

const attribute = ({ attributes }: Element, name: string): string | undefined => attributes[name];

const byId = (elements: readonly Element[]): Elements => new Map(elements.map(element => [attribute(element, "id") ?? "", element]));

const named = (elements: Elements, address: string | undefined): Element | undefined => elements.get((address ?? "").replace(/^#/, ""));

const scaling = ([x = 1, y = 1, z = 1]: readonly number[]): Matrix => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];

const unread = (what: string) => (): Matrix => { throw new Error(`The Collada file places a node by <${what}>, which is not read`); };

const MOVES: ReadonlyMap<string, (numbers: readonly number[]) => readonly number[]> = new Map([
    ["matrix", (numbers: readonly number[]) => transposed(Array.from({ length: ROW }, (_, row) => numbers.slice(row * ROW, (row + 1) * ROW))).flat()],
    ["translate", ([x = 0, y = 0, z = 0]: readonly number[]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]],
    ["rotate", ([x = 0, y = 0, z = 0, degrees = 0]: readonly number[]) => quaternionMatrix(quaternionAbout((unitVectorOf([x, y, z]) ?? [0, 0, 1]) as Inputs.Base.Vector3, degrees))],
    ["scale", scaling], ["skew", unread("skew")], ["lookat", unread("lookat")],
]);

const placeOf = ({ children }: Element): Matrix => children.filter(({ name }) => MOVES.has(name)).reduceRight<Matrix>((place, move) => {
    const matrix = MOVES.get(move.name)!(numbersOf(move));
    if (!isTransformMatrix(matrix)) {
        throw new Error("The Collada file places a node by a matrix that has not 16 numbers");
    }
    return followedBy(place, matrix);
}, [...IDENTITY_MATRIX]);

const wholeFrom = (least: number, written: string | undefined, wording: string): number => {
    const number = Number(written ?? least);
    if (!Number.isSafeInteger(number) || number < least) {
        throw new Error(`The Collada file lays out its points or normals ${wording} of ${written}; it must be a whole number from ${least}`);
    }
    return number;
};

const triplesOf = (source: Element): readonly number[] => {
    const layout = childAt(source, "technique_common", "accessor")?.attributes;
    const [stride, first] = [wholeFrom(POSITION_SIZE, layout?.["stride"], "by a stride"), wholeFrom(0, layout?.["offset"], "from an offset")];
    const values = numbersOf(childAt(source, "float_array"));
    return stride === POSITION_SIZE && first === 0 ? values : values.filter((_, at) => at >= first && (at - first) % stride < POSITION_SIZE);
};

const checkedCounts = (counts: readonly number[], written: number): readonly number[] => {
    const wrong = counts.find(count => !(Number.isInteger(count) && count >= 0));
    if (wrong !== undefined) {
        throw new Error(`The Collada file has a face of ${wrong} corners`);
    }
    const together = counts.reduce((sum, count) => sum + count, 0);
    if (together > written) {
        throw new Error(`The Collada file has faces of ${together} corners together, where it writes ${written}`);
    }
    return counts;
};

const cornersOf = ({ name, children }: Element, counts: readonly number[], lengths: readonly number[], written: number): FaceCorners => {
    let start = 0;
    if (name === "tristrips") {
        return { corners: lengths.flatMap(length => strippedCorners((start += length) - length, length)) };
    }
    if (name === "polygons" && children.some(child => child.name === "ph")) {
        throw new Error("The Collada file has faces with holes, which are not read; save it with triangles");
    }
    if (name !== "polylist" && name !== "polygons") {
        return { corners: fannedCorners(lengths) };
    }
    const sizes = checkedCounts(name === "polylist" ? counts : lengths, written);
    const corners = sizes.flatMap(size => {
        start += size;
        return size < FEWEST_CORNERS_OF_A_FACE ? [] : Array.from({ length: size }, (_, at) => start - size + at);
    });
    return { corners, sizes: sizes.filter(size => size >= FEWEST_CORNERS_OF_A_FACE) };
};

const facesOf = (faces: Element, sourceOfPoints: (semantic: string) => string | undefined, valuesOf: (id: string | undefined) => readonly number[] | undefined): ColladaFaces["read"] => {
    const inputs = childrenOf(faces, "input");
    const offsetOf = (input: Element): number => wholeFrom(0, attribute(input, "offset"), "from an offset");
    const step = Math.max(...inputs.map(offsetOf)) + 1;
    const runs = childrenOf(faces, "p").map(numbersOf);
    const written = runs.length === 1 ? runs[0]! : runs.flat();
    const triangle = Array.from({ length: written.length / step / POSITION_SIZE }, () => POSITION_SIZE);
    const { corners, sizes } = cornersOf(faces, numbersOf(childAt(faces, "vcount")), faces.name === "triangles" ? triangle : runs.map(({ length }) => length / step), written.length / step);
    const read = (semantic: string, sourceId: (input: Element) => string | undefined): CornerValues | undefined => {
        const input = inputs.find(({ attributes }) => attributes["semantic"] === semantic);
        const values = input === undefined ? undefined : valuesOf(sourceId(input));
        const offset = input === undefined ? 0 : offsetOf(input);
        return values === undefined ? undefined : { values, indexes: corners.map(corner => written[corner * step + offset] ?? -1) };
    };
    const places = read("VERTEX", () => sourceOfPoints("POSITION"));
    return places === undefined || corners.length === 0 ? undefined : pairedCorners(places, read("NORMAL", ({ attributes }) => attributes["source"]) ?? read("VERTEX", () => sourceOfPoints("NORMAL")), "Collada file", sizes);
};

const meshFaces = (mesh: Element): ColladaFaces[] => {
    const sources = byId(childrenOf(mesh, "source"));
    const triples = readOnce(triplesOf);
    const valuesOf = (id: string | undefined): readonly number[] | undefined => {
        const source = named(sources, id);
        return source === undefined ? undefined : triples(source);
    };
    const ofPoints = new Map(childrenOf(childAt(mesh, "vertices"), "input").reverse().map(({ attributes }) => [attributes["semantic"], attributes["source"]]));
    return mesh.children.filter(({ name }) => FACES.has(name)).map(faces => ({ material: attribute(faces, "material"), read: facesOf(faces, semantic => ofPoints.get(semantic), valuesOf) }));
};

const looksIn = (root: Element): ReadonlyMap<string, MeshFileLook | undefined> => {
    const effects = byId(allOf(root, "effect"));
    const lookOf = readOnce((effect): MeshFileLook | undefined => {
        const [red, green, blue] = numbersOf(childAt(allOf(effect, "diffuse")[0], "color")).map(channel => Math.round(Math.min(Math.max(channel, 0), 1) * CHANNEL_MAX));
        return red === undefined || green === undefined || blue === undefined ? undefined : { ...FILE_LOOK, color: hexOfChannels([red, green, blue]) };
    });
    return new Map(allOf(root, "material").map((material): [string, MeshFileLook | undefined] => {
        const effect = named(effects, childAt(material, "instance_effect")?.attributes["url"]);
        return [attribute(material, "id") ?? "", effect === undefined ? undefined : lookOf(effect)];
    }));
};

const nodesOf = (root: Element, scene: Element | undefined): ColladaNode[] => {
    const nodes = byId(allOf(root, "node"));
    const standOf = readOnce((element): ColladaStand => ({
        name: attribute(element, "name") ?? attribute(element, "id"),
        matrix: placeOf(element),
        inner: [...childrenOf(element, "node"), ...childrenOf(element, "instance_node").flatMap(({ attributes }) => named(nodes, attributes["url"]) ?? [])],
    }));
    const placed: ColladaNode[] = [];
    const waiting = childrenOf(scene, "node").map((element): ColladaNode => ({ element, names: [], above: [...IDENTITY_MATRIX], depth: 0 }));
    for (const { element, names: outer, above, depth } of waiting) {
        if (depth > DEEPEST_NODE || waiting.length > MOST_NODES) {
            throw new Error("The Collada file has nodes that hold themselves, or too many to read");
        }
        const { name, matrix, inner } = standOf(element);
        const names = name === undefined ? outer : [...outer, name];
        const placement = followedBy(matrix, above);
        placed.push({ element, names, above: placement, depth });
        inner.forEach(child => { waiting.push({ element: child, names, above: placement, depth: depth + 1 }); });
    }
    return placed;
};

export const isCollada = (text: string): boolean => text.trimStart().startsWith("<") && /<COLLADA[\s>]/.test(text);

export function piecesOfCollada(text: string): MeshFilePiece[] {
    const root = xmlElementOf(text, "file", "Collada file");
    const meters = Number(childAt(root, "asset", "unit")?.attributes["meter"] ?? 1);
    const inMeters = scaling([meters, meters, meters]);
    const [scenes, geometries, looks] = [byId(allOf(root, "visual_scene")), byId(allOf(root, "geometry")), looksIn(root)];
    const shown = named(scenes, childAt(root, "scene", "instance_visual_scene")?.attributes["url"]) ?? [...scenes.values()][0];
    const spend = cornerBudget(text.length);
    const facesIn = readOnce(meshFaces);
    const drawingsIn = readOnce((node): ColladaDrawing[] => childrenOf(node, "instance_geometry").flatMap(instance => {
        const mesh = childAt(named(geometries, attribute(instance, "url")), "mesh");
        const worn = new Map(allOf(instance, "instance_material").map(({ attributes }) => [attributes["symbol"], (attributes["target"] ?? "").replace(/^#/, "")]));
        return (mesh === undefined ? [] : facesIn(mesh)).flatMap(({ material, read }) => (read === undefined ? [] : [{ shape: read, look: looks.get(worn.get(material) ?? "") }]));
    }));
    return nodesOf(root, shown).flatMap(({ element, names, above }) => drawingsIn(element).map(({ shape, look }): MeshFilePiece => {
        spend(shape.triangles.length);
        return { ...shape, names, look, matrix: followedBy(above, inMeters) };
    }));
}

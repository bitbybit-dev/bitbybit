import type { GlbContent, GlbPrimitive, GltfComponent, GltfMeshes, GltfNamedNumbers, GltfNumbers, GltfNumbersPlace, GltfNumbersSource } from "../helper-types";
import { FEWEST_NUMBERS_READ, NUMBERS_PER_BYTE } from "./faces.constants";
import { glbContentOf } from "./glb";
import {
    GLTF_BYTE, GLTF_FLOAT, GLTF_MOST_BYTE, GLTF_MOST_SHORT, GLTF_MOST_UNSIGNED_BYTE, GLTF_MOST_UNSIGNED_SHORT, GLTF_SHORT, GLTF_TRIANGLES, GLTF_UNSIGNED_BYTE, GLTF_UNSIGNED_INT, GLTF_UNSIGNED_SHORT, GLTF_WIDTHS,
} from "./glb.constants";
import { WorkBudget } from "./work-budget";

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === "object" && value !== null && !Array.isArray(value);

const areObjects = (value: unknown): boolean => Array.isArray(value) && value.every(isObject);

const isPrimitive = (value: unknown): boolean => isObject(value) && isObject(value["attributes"]) && (value["targets"] === undefined || areObjects(value["targets"]));

const isMesh = (value: unknown): boolean => isObject(value) && Array.isArray(value["primitives"]) && value["primitives"].every(isPrimitive);

function meshesIn(json: unknown): GltfMeshes {
    const known = isObject(json) ? { accessors: json["accessors"] ?? [], bufferViews: json["bufferViews"] ?? [], meshes: json["meshes"] ?? [] } : undefined;
    if (known === undefined || !areObjects(known.accessors) || !areObjects(known.bufferViews) || !Array.isArray(known.meshes) || !known.meshes.every(isMesh)) {
        throw new Error("The glb's JSON is not glTF: its meshes, accessors or buffer views are not lists of objects");
    }
    return known as GltfMeshes;
}

const COMPONENTS: ReadonlyMap<number, GltfComponent> = new Map<number, GltfComponent>([
    [GLTF_FLOAT, { size: Float32Array.BYTES_PER_ELEMENT, most: 1, isWhole: false, read: (view, at) => view.getFloat32(at, true), packed: bytes => new Float32Array(bytes) }],
    [GLTF_UNSIGNED_INT, { size: Uint32Array.BYTES_PER_ELEMENT, most: 1, isWhole: true, read: (view, at) => view.getUint32(at, true), packed: bytes => new Uint32Array(bytes) }],
    [GLTF_UNSIGNED_SHORT, { size: Uint16Array.BYTES_PER_ELEMENT, most: GLTF_MOST_UNSIGNED_SHORT, isWhole: true, read: (view, at) => view.getUint16(at, true), packed: bytes => Uint32Array.from(new Uint16Array(bytes)) }],
    [GLTF_UNSIGNED_BYTE, { size: 1, most: GLTF_MOST_UNSIGNED_BYTE, isWhole: true, read: (view, at) => view.getUint8(at) }],
    [GLTF_SHORT, { size: Int16Array.BYTES_PER_ELEMENT, most: GLTF_MOST_SHORT, isWhole: false, read: (view, at) => view.getInt16(at, true) }],
    [GLTF_BYTE, { size: 1, most: GLTF_MOST_BYTE, isWhole: false, read: (view, at) => view.getInt8(at) }],
]);

const isCount = (count: unknown): boolean => Number.isInteger(count) && (count as number) >= 0;

const spendOn = (budget: WorkBudget, numbers: number): void => {
    if (!budget.spend(numbers)) {
        throw new Error("The glb's accessors ask for its numbers so often that they make more than are read");
    }
};

function numbersAt({ binary, gltf, budget }: GltfNumbersSource, { bufferView, byteOffset = 0, componentType, type, count, normalized = false }: GltfNumbersPlace): GltfNumbers | undefined {
    const view = gltf.bufferViews[bufferView ?? -1];
    const width = GLTF_WIDTHS.get(type);
    const component = COMPONENTS.get(componentType);
    if (view === undefined || (view.buffer ?? 0) !== 0 || width === undefined || component === undefined) {
        return undefined;
    }
    const { size, most, isWhole, read, packed } = component;
    const own = width * size;
    const stride = view.byteStride || own;
    if (stride < own) {
        throw new Error("The glb's numbers overlap: its buffer view steps by less than one of them");
    }
    if (![view.byteOffset ?? 0, byteOffset, stride].every(isCount)) {
        throw new Error("The glb's JSON is not glTF: its numbers start or step by something else than whole bytes from 0");
    }
    const start = (view.byteOffset ?? 0) + byteOffset;
    const end = start + (count === 0 ? 0 : (count - 1) * stride + own);
    if (!(end <= binary.byteLength)) {
        throw new Error("The glb's numbers run past the end of its binary chunk");
    }
    spendOn(budget, count * width);
    if (packed !== undefined && stride === own && !normalized) {
        return packed(Uint8Array.from(binary.subarray(start, end)).buffer);
    }
    const bytes = new DataView(binary.buffer, binary.byteOffset + start, end - start);
    const numberAt = (_: unknown, at: number): number => {
        const value = read(bytes, Math.floor(at / width) * stride + (at % width) * size);
        return normalized ? Math.max(value / most, -1) : value;
    };
    const length = count * width;
    return isWhole && !normalized ? Uint32Array.from({ length }, numberAt) : Float32Array.from({ length }, numberAt);
}

function numbersOf(source: GltfNumbersSource, index: number): GltfNumbers | undefined {
    const { binary, gltf, budget } = source;
    const accessor = gltf.accessors[index];
    if (accessor === undefined) {
        return undefined;
    }
    const { sparse, count, type } = accessor;
    if (!isCount(count) || (sparse !== undefined && !isCount(sparse.count))) {
        throw new Error("The glb's JSON is not glTF: an accessor does not count its numbers");
    }
    const numbers = numbersAt(source, accessor);
    if (sparse === undefined) {
        return numbers;
    }
    const places = numbersAt(source, { ...sparse.indices, type: "SCALAR", count: sparse.count });
    const values = numbersAt(source, { ...accessor, byteOffset: 0, ...sparse.values, count: sparse.count });
    if (places === undefined || values === undefined || (numbers === undefined && accessor.bufferView !== undefined)) {
        return undefined;
    }
    if (places.some(place => place >= count)) {
        throw new Error("The glb's JSON is not glTF: an accessor replaces numbers it does not have");
    }
    if (numbers === undefined && count > binary.byteLength) {
        throw new Error("The glb's JSON is not glTF: an accessor counts more numbers than its file has bytes");
    }
    const width = GLTF_WIDTHS.get(type)!;
    if (numbers === undefined) {
        spendOn(budget, count * width);
    }
    const replaced = numbers ?? new Float32Array(count * width);
    places.forEach((place, at) => replaced.set(values.subarray(at * width, (at + 1) * width), place * width));
    return replaced;
}

export function primitivesOf({ json, binary }: GlbContent, isRead: (mesh: number) => boolean = () => true): GlbPrimitive[] {
    const gltf = meshesIn(json);
    const source: GltfNumbersSource = { binary, gltf, budget: WorkBudget.forInput(binary.byteLength, NUMBERS_PER_BYTE, FEWEST_NUMBERS_READ) };
    const known = new Map<number, GltfNumbers | undefined>();
    const numbersIn = (accessor: number | undefined): GltfNumbers | undefined => {
        if (accessor !== undefined && !known.has(accessor)) {
            known.set(accessor, numbersOf(source, accessor));
        }
        return accessor === undefined ? undefined : known.get(accessor);
    };
    const named = (accessors: Readonly<Record<string, number>>): GltfNamedNumbers => Object.fromEntries(Object.entries(accessors).map(([name, accessor]) => [name, numbersIn(accessor)]));
    return gltf.meshes.flatMap(({ primitives }, mesh) => (isRead(mesh) ? primitives : []).map(({ attributes, indices, targets, mode = GLTF_TRIANGLES, material }) =>
        ({ mesh, mode, material, attributes: named(attributes), indices: numbersIn(indices), isIndexed: indices !== undefined, targets: (targets ?? []).map(named) })));
}

export const glbPrimitivesOf = (glb: Uint8Array): GlbPrimitive[] => primitivesOf(glbContentOf(glb));

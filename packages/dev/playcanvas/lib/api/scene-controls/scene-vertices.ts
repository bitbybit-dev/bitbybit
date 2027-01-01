import * as pc from "playcanvas";
import { MOST_IN_VERTEX_KIND, NUMBERS_PER_POINT } from "./scene-controls.constants";
import type { DrawnInstance, NumberArray, NumberArrayMaker, NumberKind, VertexNumbers } from "./scene-controls-types";

const VERTEX_KINDS = new Map<number, NumberKind>([
    [pc.TYPE_INT8, { Numbers: Int8Array, most: MOST_IN_VERTEX_KIND.int8 }],
    [pc.TYPE_UINT8, { Numbers: Uint8Array, most: MOST_IN_VERTEX_KIND.uint8 }],
    [pc.TYPE_INT16, { Numbers: Int16Array, most: MOST_IN_VERTEX_KIND.int16 }],
    [pc.TYPE_UINT16, { Numbers: Uint16Array, most: MOST_IN_VERTEX_KIND.uint16 }],
    [pc.TYPE_FLOAT32, { Numbers: Float32Array, most: MOST_IN_VERTEX_KIND.float32 }],
]);

const INDEX_KINDS = new Map<number, NumberArrayMaker>([
    [pc.INDEXFORMAT_UINT8, Uint8Array],
    [pc.INDEXFORMAT_UINT16, Uint16Array],
    [pc.INDEXFORMAT_UINT32, Uint32Array],
]);

let countedUp = new Uint32Array();

function countTo(end: number): Uint32Array {
    if (countedUp.length < end) {
        countedUp = Uint32Array.from({ length: Math.max(end, countedUp.length * 2) }, (_, index) => index);
    }
    return countedUp;
}

function numbersIn(locked: ArrayBuffer | ArrayBufferView, Numbers: NumberArrayMaker): NumberArray {
    const [buffer, start] = ArrayBuffer.isView(locked) ? [locked.buffer, locked.byteOffset] : [locked, 0];
    return new Numbers(buffer, start, Math.floor(locked.byteLength / Numbers.BYTES_PER_ELEMENT));
}

export const floatsIn = (buffer: pc.VertexBuffer): NumberArray => numbersIn(buffer.lock(), Float32Array);

export function vertexNumbersOf({ vertexBuffer }: pc.Mesh, semantic: string): VertexNumbers | undefined {
    const element = (vertexBuffer as pc.VertexBuffer | null)?.format.elements.find(({ name }) => name === semantic);
    const kind = element && VERTEX_KINDS.get(element.dataType);
    if (!kind) {
        return undefined;
    }
    const { Numbers, most } = kind;
    return {
        values: numbersIn(vertexBuffer.lock(), Numbers),
        first: element.offset / Numbers.BYTES_PER_ELEMENT,
        stride: element.stride / Numbers.BYTES_PER_ELEMENT,
        components: element.numComponents,
        perUnit: element.normalize ? most : 1,
        type: element.dataType,
    };
}

export function trianglesOf({ primitive: [part], indexBuffer: [buffer] }: pc.Mesh): NumberArray | undefined {
    if (part?.type !== pc.PRIMITIVE_TRIANGLES) {
        return undefined;
    }
    const end = part.base + part.count;
    if (!part.indexed || !buffer) {
        return countTo(end).subarray(part.base, end);
    }
    const Numbers = INDEX_KINDS.get(buffer.format);
    return Numbers && numbersIn(buffer.lock(), Numbers).subarray(part.base, end);
}

export function plainNumbers({ values, first, stride, components, perUnit }: VertexNumbers, count: number): Float32Array<ArrayBuffer> {
    const numbers = new Float32Array(count * components);
    for (let index = 0; index < count; index++) {
        for (let component = 0; component < components; component++) {
            numbers[index * components + component] = values[first + index * stride + component]! / perUnit;
        }
    }
    return numbers;
}

export function shapeOf({ mesh, morphInstance }: DrawnInstance): VertexNumbers | undefined {
    const positions = vertexNumbersOf(mesh, pc.SEMANTIC_POSITION);
    const moved = morphInstance?.morph.targets.map(({ deltaPositions }, index) => ({ offsets: deltaPositions, weight: morphInstance.getWeight(index) })).filter(({ offsets, weight }) => offsets && weight !== 0) ?? [];
    if (!positions || moved.length === 0) {
        return positions;
    }
    const values = plainNumbers(positions, mesh.vertexBuffer.numVertices);
    for (const { offsets, weight } of moved) {
        values.forEach((value, index) => { values[index] = value + offsets[index]! * weight; });
    }
    return { values, first: 0, stride: NUMBERS_PER_POINT, components: NUMBERS_PER_POINT, perUnit: 1, type: pc.TYPE_FLOAT32 };
}

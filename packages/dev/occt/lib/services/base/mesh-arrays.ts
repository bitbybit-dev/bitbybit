import type * as Inputs from "../../api/inputs";
import { pointAt, XYZ } from "./kernel-arrays";
import type { AnalysisOf, DecodedMeshOf, FaceLayout, FaceSpan } from "./mesh-arrays-types";
import { unwrappedFacesOf } from "./mesh-unwraps";
import type { UnwrappedNodes } from "./mesh-unwraps-types";

/**
 * The triangulated mesh of a shape as the kernel lays it out: every face's nodes, normals, UVs and
 * triangles concatenated in face order, one fixed-size record per face, then the edges and vertices.
 * A document's mesh adds one colour record per face; a mesh asked for with metadata adds one record
 * per face and per edge, with the adjacent and incident face indices concatenated after them. A
 * surface analysis adds one value per node, in the order of the positions, and each set of faces laid
 * flat together two.
 */
export interface MeshArrays {
    positions: Float64Array;
    normals: Float64Array;
    uvs: Float64Array;
    triangles: Int32Array;
    faces: Int32Array;
    faceCentres: Float64Array;
    edgePoints: Float64Array;
    edges: Int32Array;
    edgeMiddles: Float64Array;
    vertices: Float64Array;
    faceColors?: Int32Array;
    faceMetadata?: Float64Array;
    faceTypes?: Int32Array;
    faceAdjacency?: Int32Array;
    edgeMetadata?: Float64Array;
    edgeTypes?: Int32Array;
    edgeIncidence?: Int32Array;
    analysis?: Float64Array;
    unwraps?: UnwrappedNodes[];
}

/**
 * What a mesh carries besides its geometry: the colour groups of a document, the metadata, and the
 * values of a surface analysis.
 */
export interface MeshContents {
    colors: boolean;
    metadata: boolean;
    analysis?: boolean;
}

type DecodedFace = Omit<Inputs.OCCT.DecomposedFaceDto, "centerPoint" | "centerNormal"> & {
    centerPoint: Inputs.Base.Point3 | null;
    centerNormal: Inputs.Base.Vector3 | null;
};

type FaceFacts = Pick<DecodedFace, "faceIndex" | "numberOfTriangles" | "centerPoint" | "centerNormal" | "area" | "centerOfMass" | "surfaceType" | "tolerance" | "adjacentFaces" | "faceUid">;

const UV = 2;
const TRIANGLE_CORNERS = 3;
const HEXADECIMAL = 16;
const HAS_UVS_AT = 3;
const CENTRE_POINT_AT = 1;
const CENTRE_NORMAL_AT = 4;
const TOLERANCE_AT = 4;
const FACE_UID_AT = 5;
const EDGE_UID_AT = 4;

export const FACE_RECORD = 4;
export const FACE_CENTRE_RECORD = 7;
export const EDGE_RECORD = 2;
export const FACE_COLOR_RECORD = 5;
export const FACE_METADATA_RECORD = 6;
export const FACE_TYPE_RECORD = 2;
export const EDGE_METADATA_RECORD = 5;
export const EDGE_TYPE_RECORD = 3;

/** The names the kernel's JSON gives surface types, by the code its buffers carry. */
export const SURFACE_TYPE_NAMES = ["Plane", "Cylinder", "Cone", "Sphere", "Torus", "BezierSurface", "BSplineSurface", "SurfaceOfRevolution", "SurfaceOfExtrusion", "OffsetSurface", "OtherSurface"] as const;

/** The names the kernel's JSON gives curve types, by the code its buffers carry. */
export const CURVE_TYPE_NAMES = ["Line", "Circle", "Ellipse", "Hyperbola", "Parabola", "BezierCurve", "BSplineCurve", "OffsetCurve", "OtherCurve"] as const;

function numbers(source: Float64Array | Int32Array, start: number, end: number): number[] {
    const result = new Array<number>(end - start);
    for (let i = start; i < end; i++) {
        result[i - start] = source[i]!;
    }
    return result;
}

function points(source: Float64Array, first: number, count: number): Inputs.Base.Point3[] {
    const result = new Array<Inputs.Base.Point3>(count);
    for (let i = 0; i < count; i++) {
        result[i] = pointAt(source, XYZ * (first + i));
    }
    return result;
}

const DISAGREE = "the kernel's mesh buffers disagree with their records";

function expectLength(name: string, actual: number, expected: number): void {
    if (actual !== expected) {
        throw new Error(`${DISAGREE}: ${name} holds ${actual} numbers where ${expected} were described`);
    }
}

function expectWholeRecords(name: string, length: number, size: number): void {
    if (length % size !== 0) {
        throw new Error(`${DISAGREE}: ${name} holds ${length} numbers, not whole records of ${size}`);
    }
}

function required<T>(name: string, array: T | undefined): T {
    if (array === undefined) {
        throw new Error(`${DISAGREE}: ${name} is missing`);
    }
    return array;
}

function typeName(names: readonly string[], code: number, kind: string): string {
    const name = names[code];
    if (name === undefined) {
        throw new Error(`${DISAGREE}: ${code} is not a ${kind} type`);
    }
    return name;
}

function sumOfCounts(records: Int32Array, size: number, at: number): number {
    let total = 0;
    for (let record = at; record < records.length; record += size) {
        total += records[record]!;
    }
    return total;
}

function checkContents(arrays: MeshArrays, contents: MeshContents): void {
    const faceCount = arrays.faces.length / FACE_RECORD;
    const edgeCount = arrays.edges.length / EDGE_RECORD;
    if (contents.colors) {
        expectLength("faceColors", required("faceColors", arrays.faceColors).length, FACE_COLOR_RECORD * faceCount);
    }
    if (contents.metadata) {
        const faceTypes = required("faceTypes", arrays.faceTypes);
        const edgeTypes = required("edgeTypes", arrays.edgeTypes);
        expectLength("faceMetadata", required("faceMetadata", arrays.faceMetadata).length, FACE_METADATA_RECORD * faceCount);
        expectLength("faceTypes", faceTypes.length, FACE_TYPE_RECORD * faceCount);
        expectLength("faceAdjacency", required("faceAdjacency", arrays.faceAdjacency).length, sumOfCounts(faceTypes, FACE_TYPE_RECORD, 1));
        expectLength("edgeMetadata", required("edgeMetadata", arrays.edgeMetadata).length, EDGE_METADATA_RECORD * edgeCount);
        expectLength("edgeTypes", edgeTypes.length, EDGE_TYPE_RECORD * edgeCount);
        expectLength("edgeIncidence", required("edgeIncidence", arrays.edgeIncidence).length, sumOfCounts(edgeTypes, EDGE_TYPE_RECORD, 2));
    }
    if (contents.analysis) {
        expectLength("analysis", required("analysis", arrays.analysis).length, arrays.positions.length / XYZ);
    }
    for (const unwrapped of arrays.unwraps ?? []) {
        if (unwrapped.faces.length > 0) {
            expectLength("unwraps", unwrapped.coordinates.length, arrays.positions.length / XYZ * UV);
        }
    }
}

function hex(value: number): string {
    return value.toString(HEXADECIMAL).padStart(2, "0");
}

function colorGroups(arrays: MeshArrays): Inputs.OCCT.FaceColorGroups {
    const colors = required("faceColors", arrays.faceColors);
    const byColor = new Map<string, number[]>();
    for (let f = 0; f * FACE_RECORD < arrays.faces.length; f++) {
        const record = f * FACE_COLOR_RECORD;
        if (colors[record] !== 1) {
            continue;
        }
        const color = `#${Array.from(colors.subarray(record + 1, record + FACE_COLOR_RECORD), hex).join("")}`;
        const faces = byColor.get(color);
        if (faces) {
            faces.push(arrays.faces[f * FACE_RECORD]!);
        } else {
            byColor.set(color, [arrays.faces[f * FACE_RECORD]!]);
        }
    }
    const groups: Inputs.OCCT.FaceColorGroups = {};
    for (const color of [...byColor.keys()].sort()) {
        groups[color] = byColor.get(color)!;
    }
    return groups;
}

function checkLengths(arrays: MeshArrays): void {
    expectWholeRecords("faces", arrays.faces.length, FACE_RECORD);
    expectWholeRecords("edges", arrays.edges.length, EDGE_RECORD);
    expectWholeRecords("vertices", arrays.vertices.length, XYZ);
    const faceCount = arrays.faces.length / FACE_RECORD;
    let nodes = 0;
    let uvNodes = 0;
    let triangles = 0;
    for (let record = 0; record < arrays.faces.length; record += FACE_RECORD) {
        nodes += arrays.faces[record + 1]!;
        uvNodes += arrays.faces[record + HAS_UVS_AT] === 1 ? arrays.faces[record + 1]! : 0;
        triangles += arrays.faces[record + 2]!;
    }
    let samples = 0;
    for (let record = 0; record < arrays.edges.length; record += EDGE_RECORD) {
        samples += arrays.edges[record + 1]!;
    }
    expectLength("positions", arrays.positions.length, XYZ * nodes);
    expectLength("normals", arrays.normals.length, XYZ * nodes);
    expectLength("uvs", arrays.uvs.length, UV * uvNodes);
    expectLength("triangles", arrays.triangles.length, TRIANGLE_CORNERS * triangles);
    expectLength("faceCentres", arrays.faceCentres.length, FACE_CENTRE_RECORD * faceCount);
    expectLength("edgePoints", arrays.edgePoints.length, XYZ * samples);
    expectLength("edgeMiddles", arrays.edgeMiddles.length, XYZ * (arrays.edges.length / EDGE_RECORD));
}

function decodeWith<G extends object, A>(arrays: MeshArrays, contents: MeshContents, layout: FaceLayout<G, A>): DecodedMeshOf<G & FaceFacts & AnalysisOf<A>, A> {
    checkLengths(arrays);
    checkContents(arrays, contents);
    const faceList: (G & FaceFacts & AnalysisOf<A>)[] = [];
    const spans = new Map<number, FaceSpan>();
    let node = 0;
    let uvNode = 0;
    let triangle = 0;
    let adjacent = 0;
    for (let f = 0; f * FACE_RECORD < arrays.faces.length; f++) {
        const record = f * FACE_RECORD;
        const span: FaceSpan = { node, nodes: arrays.faces[record + 1]!, uvNode, hasUvs: arrays.faces[record + HAS_UVS_AT] === 1, triangle, triangles: arrays.faces[record + 2]! };
        const centre = f * FACE_CENTRE_RECORD;
        const hasCentre = arrays.faceCentres[centre] === 1;
        const face: G & FaceFacts & AnalysisOf<A> = {
            faceIndex: arrays.faces[record]!,
            ...layout.geometry(span),
            numberOfTriangles: span.triangles,
            centerPoint: hasCentre ? pointAt(arrays.faceCentres, centre + CENTRE_POINT_AT) : null,
            centerNormal: hasCentre ? pointAt(arrays.faceCentres, centre + CENTRE_NORMAL_AT) : null,
        };
        if (contents.metadata) {
            const metadata = arrays.faceMetadata!;
            const types = arrays.faceTypes!;
            const at = f * FACE_METADATA_RECORD;
            const count = types[f * FACE_TYPE_RECORD + 1]!;
            face.area = metadata[at]!;
            face.centerOfMass = pointAt(metadata, at + 1);
            face.surfaceType = typeName(SURFACE_TYPE_NAMES, types[f * FACE_TYPE_RECORD]!, "surface");
            face.tolerance = metadata[at + TOLERANCE_AT]!;
            face.adjacentFaces = numbers(arrays.faceAdjacency!, adjacent, adjacent + count);
            face.faceUid = metadata[at + FACE_UID_AT]!;
            adjacent += count;
        }
        if (contents.analysis) {
            face.analysisValues = layout.analysis(span);
        }
        faceList.push(face);
        spans.set(face.faceIndex, span);
        node += span.nodes;
        uvNode += span.hasUvs ? span.nodes : 0;
        triangle += span.triangles;
    }

    const edgeList: Inputs.OCCT.DecomposedEdgeDto[] = [];
    let sample = 0;
    let incident = 0;
    for (let e = 0; e * EDGE_RECORD < arrays.edges.length; e++) {
        const samples = arrays.edges[e * EDGE_RECORD + 1]!;
        const edge: Inputs.OCCT.DecomposedEdgeDto = {
            edgeIndex: arrays.edges[e * EDGE_RECORD]!,
            middlePoint: pointAt(arrays.edgeMiddles, XYZ * e),
            vertexCoord: points(arrays.edgePoints, sample, samples),
        };
        if (contents.metadata) {
            const metadata = arrays.edgeMetadata!;
            const types = arrays.edgeTypes!;
            const at = e * EDGE_METADATA_RECORD;
            const count = types[e * EDGE_TYPE_RECORD + 2]!;
            edge.length = metadata[at]!;
            edge.centerOfMass = pointAt(metadata, at + 1);
            edge.curveType = typeName(CURVE_TYPE_NAMES, types[e * EDGE_TYPE_RECORD]!, "curve");
            edge.degenerated = types[e * EDGE_TYPE_RECORD + 1] === 1;
            edge.incidentFaces = numbers(arrays.edgeIncidence!, incident, incident + count);
            edge.edgeUid = metadata[at + EDGE_UID_AT]!;
            incident += count;
        }
        edgeList.push(edge);
        sample += samples;
    }

    const mesh: DecodedMeshOf<G & FaceFacts & AnalysisOf<A>, A> = { faceList, edgeList, pointsList: points(arrays.vertices, 0, arrays.vertices.length / XYZ) };
    if (contents.colors) {
        mesh.colorGroups = colorGroups(arrays);
    }
    if (arrays.unwraps !== undefined) {
        mesh.unwraps = arrays.unwraps.map(unwrapped => unwrappedFacesOf(unwrapped, spans, layout.unwrapped(unwrapped.coordinates)));
    }
    return mesh;
}

/**
 * Builds the decomposed mesh the kernel's JSON describes from its flat arrays: the same objects, the
 * same keys in the same order and the same numbers, including a null centre for a face without a
 * surface, the metadata of every face and edge when `contents` asks for it and a document's colour
 * groups. The values of a surface analysis, which the JSON cannot carry, follow each face's other keys.
 * @throws Error when an array holds more or fewer numbers than the records describe
 */
export function decodeMeshArrays(arrays: MeshArrays, contents: MeshContents = { colors: false, metadata: false }): Inputs.OCCT.DecomposedMeshDto {
    return decodeWith(arrays, contents, {
        geometry: span => ({
            vertexCoord: numbers(arrays.positions, XYZ * span.node, XYZ * (span.node + span.nodes)),
            vertexCoordVec: points(arrays.positions, span.node, span.nodes),
            uvs: span.hasUvs ? numbers(arrays.uvs, UV * span.uvNode, UV * (span.uvNode + span.nodes)) : [],
            normalCoord: numbers(arrays.normals, XYZ * span.node, XYZ * (span.node + span.nodes)),
            triIndexes: numbers(arrays.triangles, TRIANGLE_CORNERS * span.triangle, TRIANGLE_CORNERS * (span.triangle + span.triangles)),
        }),
        analysis: span => numbers(arrays.analysis!, span.node, span.node + span.nodes),
        unwrapped: coordinates => span => numbers(coordinates, UV * span.node, UV * (span.node + span.nodes)),
    }) as Inputs.OCCT.DecomposedMeshDto;
}

/**
 * Builds the same mesh as `decodeMeshArrays` for drawing: each face's positions, normals, uvs,
 * triangles and analysis values are single-precision views into one typed array per kind, made in
 * one pass over the kernel's arrays, and no face repeats its positions as points.
 * @throws Error when an array holds more or fewer numbers than the records describe
 */
export function decodeMeshBuffers(arrays: MeshArrays, contents: MeshContents = { colors: false, metadata: false }): Inputs.OCCT.DecomposedMeshBuffersDto {
    const positions = new Float32Array(arrays.positions);
    const normals = new Float32Array(arrays.normals);
    const uvs = new Float32Array(arrays.uvs);
    const triangles = new Uint32Array(arrays.triangles.buffer, arrays.triangles.byteOffset, arrays.triangles.length);
    const analysis = arrays.analysis === undefined ? undefined : new Float32Array(arrays.analysis);
    const mesh = decodeWith(arrays, contents, {
        geometry: span => ({
            vertexCoord: positions.subarray(XYZ * span.node, XYZ * (span.node + span.nodes)),
            uvs: span.hasUvs ? uvs.subarray(UV * span.uvNode, UV * (span.uvNode + span.nodes)) : uvs.subarray(0, 0),
            normalCoord: normals.subarray(XYZ * span.node, XYZ * (span.node + span.nodes)),
            triIndexes: triangles.subarray(TRIANGLE_CORNERS * span.triangle, TRIANGLE_CORNERS * (span.triangle + span.triangles)),
        }),
        analysis: span => analysis!.subarray(span.node, span.node + span.nodes),
        unwrapped: coordinates => {
            const flat = new Float32Array(coordinates);
            return span => flat.subarray(UV * span.node, UV * (span.node + span.nodes));
        },
    });
    return mesh;
}

/**
 * The buffers form of a mesh decoded into lists, for a kernel that answered as JSON: every face's
 * numbers copied once into shared single-precision arrays, each face a view into them.
 * @throws Error when what the kernel answered is not a mesh of faces and edges
 */
export function meshBuffersFromLists(mesh: Inputs.OCCT.DecomposedMeshDto): Inputs.OCCT.DecomposedMeshBuffersDto {
    if (!Array.isArray(mesh.faceList) || !Array.isArray(mesh.edgeList)) {
        throw new Error("the kernel did not answer with a mesh of faces and edges");
    }
    let coordinates = 0;
    let uvCount = 0;
    let indexCount = 0;
    let analysisCount = 0;
    for (const face of mesh.faceList) {
        coordinates += face.vertexCoord.length;
        uvCount += face.uvs.length;
        indexCount += face.triIndexes.length;
        analysisCount += face.analysisValues?.length ?? 0;
    }
    const positions = new Float32Array(coordinates);
    const normals = new Float32Array(coordinates);
    const uvs = new Float32Array(uvCount);
    const triangles = new Uint32Array(indexCount);
    const analysis = new Float32Array(analysisCount);
    let coordinate = 0;
    let uv = 0;
    let index = 0;
    let value = 0;
    const faceList = mesh.faceList.map((face): Inputs.OCCT.DecomposedFaceBuffersDto => {
        const { vertexCoordVec: _points, analysisValues, ...facts } = face;
        positions.set(face.vertexCoord, coordinate);
        normals.set(face.normalCoord, coordinate);
        uvs.set(face.uvs, uv);
        triangles.set(face.triIndexes, index);
        const buffered: Inputs.OCCT.DecomposedFaceBuffersDto = {
            ...facts,
            vertexCoord: positions.subarray(coordinate, coordinate + face.vertexCoord.length),
            normalCoord: normals.subarray(coordinate, coordinate + face.normalCoord.length),
            uvs: uvs.subarray(uv, uv + face.uvs.length),
            triIndexes: triangles.subarray(index, index + face.triIndexes.length),
        };
        if (analysisValues !== undefined) {
            analysis.set(analysisValues, value);
            buffered.analysisValues = analysis.subarray(value, value + analysisValues.length);
            value += analysisValues.length;
        }
        coordinate += face.vertexCoord.length;
        uv += face.uvs.length;
        index += face.triIndexes.length;
        return buffered;
    });
    const buffers: Inputs.OCCT.DecomposedMeshBuffersDto = { faceList, edgeList: mesh.edgeList, pointsList: mesh.pointsList ?? [] };
    if (mesh.colorGroups !== undefined) {
        buffers.colorGroups = mesh.colorGroups;
    }
    if (mesh.isoCurveList !== undefined) {
        buffers.isoCurveList = mesh.isoCurveList;
    }
    return buffers;
}

/**
 * The polylines the kernel's iso curves come as: `counts[i]` points in polyline `i`, their x, y and
 * z one after another in `coordinates`. With `swapYZ` each point's Y and Z trade places, as a mesh
 * turned from Y-up to Z-up has them.
 * @throws Error when `coordinates` holds more or fewer numbers than the counts describe
 */
export function decodePolylines(coordinates: Float64Array, counts: Int32Array, swapYZ: boolean): Inputs.Base.Point3[][] {
    const total = counts.reduce((sum, count) => sum + count, 0);
    if (coordinates.length !== XYZ * total) {
        throw new Error(`the kernel's iso curves disagree with their counts: the points hold ${coordinates.length} numbers where ${XYZ * total} were described`);
    }
    const polylines = new Array<Inputs.Base.Point3[]>(counts.length);
    let at = 0;
    for (let i = 0; i < counts.length; i++) {
        const polyline = new Array<Inputs.Base.Point3>(counts[i]!);
        for (let p = 0; p < polyline.length; p++, at += XYZ) {
            polyline[p] = swapYZ ? [coordinates[at]!, coordinates[at + 2]!, coordinates[at + 1]!] : pointAt(coordinates, at);
        }
        polylines[i] = polyline;
    }
    return polylines;
}

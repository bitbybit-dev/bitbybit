import { Base } from "./inputs/base-inputs";
import { isFiniteNumber } from "@bitbybit-dev/base";
import type { Vector } from "@bitbybit-dev/base";
import { srgbToLinear } from "@bitbybit-dev/base/lib/api/services/helpers/color/color-space";
import { computeVertexNormals, creasedMesh } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-normals";
import { CACHE_CONFIG, DEFAULT_COLORS } from "./constants";
import { ALPHA_AT, CHANNEL_MAX, HEXADECIMAL, NEARLY_UPRIGHT, POSITION_SIZE, RAMP_MIDDLE, RGBA_SIZE, RGB_SIZE, SHORTEST_ARROW_RUN, TRIANGLE_CORNERS } from "./draw-numbers.constants";
import type { ColorSize, FlatShadedMesh, ManifoldMeshAttributes, ManifoldShadingOptions, ManifoldVertexData, MergedMeshBuffers, MeshMerge, MeshPart } from "./draw-helper-types";
import { mergedMeshBuffers } from "./mesh-buffers";
import { checkIndexedMesh } from "./mesh-checks";
import { DecalTextImages } from "./decal-text";
import type { FontReader } from "./decal-text-types";
import { add3, between3, cross3, length3, scale3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { radiansOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { linearDeterminant } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/matrices";
import * as Inputs from "./inputs";

const WITH_NORMALS = POSITION_SIZE * 2;
const UV_SIZE = 2;

/**
 * Mesh data structure for geometry processing
 */
export interface MeshData {
    positions: ArrayLike<number>;
    indices: ArrayLike<number>;
    normals: ArrayLike<number>;
    uvs?: ArrayLike<number> | undefined;
    /** One color per vertex in the order of `positions`, three or four numbers from 0 to 1 each. */
    colors?: ArrayLike<number> | undefined;
}

/**
 * A face a surface analysis colors: its vertex positions, three numbers each, and, when the face was
 * analyzed, one value per vertex in the same order.
 */
export interface SurfaceAnalysisFace {
    vertexCoord: ArrayLike<number>;
    analysisValues?: ArrayLike<number> | undefined;
}

/** A face as its index label reads it: the middle point its mesh may hold and its vertex positions, three numbers each. */
export interface LabelledFace {
    centerPoint?: Base.Point3 | null | undefined;
    vertexCoord: ArrayLike<number>;
}

/** A mesh whose faces may carry the values of a surface analysis. */
export interface SurfaceAnalysisMesh {
    faceList?: readonly SurfaceAnalysisFace[] | undefined;
}

/**
 * The values the surface analysis colors of a drawn result run over: `min` is drawn blue, `max` red,
 * and values past them keep those colors.
 * @beta
 */
export interface SurfaceAnalysisRange {
    /** The value drawn blue. */
    readonly min: number;
    /** The value drawn red. */
    readonly max: number;
}

/** The drawing options that say which surface analysis was drawn and over which range. */
export interface SurfaceAnalysisRangeOptions {
    /** The surface analysis drawn; `none` or left out, none was. */
    surfaceAnalysis?: Inputs.OCCT.surfaceAnalysisEnum | undefined;
    /** The value drawn blue. */
    analysisMin?: number | undefined;
    /** The value drawn red. */
    analysisMax?: number | undefined;
}

/**
 * The colours a surface analysis shades with, from the lowest value to the highest: blue, cyan,
 * green, yellow and red, as red, green and blue from 0 to 1, blended evenly between neighbours.
 * @beta
 */
export const SURFACE_ANALYSIS_RAMP: readonly (readonly [number, number, number])[] = [[0, 0, 1], [0, 1, 1], [0, 1, 0], [1, 1, 0], [1, 0, 0]];

function finiteRange(meshes: readonly SurfaceAnalysisMesh[]): SurfaceAnalysisRange | undefined {
    let min = Infinity;
    let max = -Infinity;
    for (const mesh of meshes) {
        for (const face of mesh.faceList ?? []) {
            const values = face.analysisValues ?? [];
            for (let at = 0; at < values.length; at++) {
                const value = values[at];
                if (isFiniteNumber(value)) {
                    min = Math.min(min, value);
                    max = Math.max(max, value);
                }
            }
        }
    }
    return min <= max ? { min, max } : undefined;
}

function rampPlace(value: number, min: number, max: number): number {
    if (max === min) {
        return value > min ? 1 : value < min ? 0 : RAMP_MIDDLE;
    }
    return Math.min(Math.max((value - min) / (max - min), 0), 1);
}

function rampColor(place: number): [number, number, number] {
    const scaled = place * (SURFACE_ANALYSIS_RAMP.length - 1);
    const stop = Math.min(Math.floor(scaled), SURFACE_ANALYSIS_RAMP.length - 2);
    const share = scaled - stop;
    const from = SURFACE_ANALYSIS_RAMP[stop]!;
    const to = SURFACE_ANALYSIS_RAMP[stop + 1]!;
    return between3([...from], [...to], share);
}

/**
 * Base class for DrawHelper implementations across all game engines.
 * Contains engine-agnostic utility methods that are shared between
 * PlayCanvas, ThreeJS, and BabylonJS implementations.
 */
export class DrawHelperCore {

    private readonly analysisRanges = new WeakMap<object, SurfaceAnalysisRange>();

    /**
     * Draws the text of decals into images before they are laid, keeping the fonts it read and the
     * images it drew for the next draw.
     * Experimental: its type may still change.
     * @beta
     */
    protected decalTexts = new DecalTextImages();

    constructor(public readonly vector: Vector) { }

    /**
     * Reads the fonts of text decals with the given reader from now on, in place of `fetch`, for an
     * application that keeps its fonts itself or reads them with its own credentials. The fonts and
     * images kept so far are dropped.
     * Experimental: what it takes may still change.
     * @param readFont - Reads the bytes of a font from its url
     * @beta
     */
    useDecalFontReader(readFont: FontReader): void {
        this.decalTexts = new DecalTextImages(readFont);
    }

    /**
     * Compute the middle position of an edge
     * @param edge - Edge with vertex coordinates
     * @returns Middle point of the edge
     */
    computeEdgeMiddlePos(edge: Pick<Inputs.OCCT.DecomposedEdgeDto, "edgeIndex" | "vertexCoord">): Base.Point3 {
        let pos: number[];
        if (edge.vertexCoord.length === 2) {
            const midFloor = edge.vertexCoord[0]!;
            const midCeil = edge.vertexCoord[1]!;
            pos = this.vector.lerp({
                first: midFloor,
                second: midCeil,
                fraction: 0.5,
            });
        } else if (edge.vertexCoord.length === 3) {
            pos = edge.vertexCoord[1]!;
        } else {
            const midFloor = edge.vertexCoord[Math.floor(edge.vertexCoord.length / 2)]!;
            const midCeil = edge.vertexCoord[Math.floor(edge.vertexCoord.length / 2 + 1)]!;
            pos = this.vector.lerp({
                first: midFloor,
                second: midCeil,
                fraction: 0.5,
            });
        }
        return pos as Base.Point3;
    }

    /**
     * The average of a face's vertex positions given flat, x, y and z one vertex after another, for a
     * face whose mesh holds no middle point.
     * @param vertexCoord - The face's vertex positions
     * @returns The average position
     */
    computeFaceMiddleOfCoordinates(vertexCoord: ArrayLike<number>): number[] {
        return this.computeFaceMiddlePos(Array.from({ length: Math.floor(vertexCoord.length / POSITION_SIZE) }, (_, at) => [vertexCoord[at * POSITION_SIZE]!, vertexCoord[at * POSITION_SIZE + 1]!, vertexCoord[at * POSITION_SIZE + 2]!]));
    }

    /**
     * Where a face's index label goes: the middle point its mesh holds, else the average of its
     * vertex positions, or undefined for a face with neither, which gets no label.
     * @param face - The face's middle point, if its mesh holds one, and its vertex positions
     * @returns The label position, or undefined when the face has nothing to place a label at
     */
    faceLabelPositionOf(face: LabelledFace): Base.Point3 | undefined {
        if (face.centerPoint !== null && face.centerPoint !== undefined) {
            return face.centerPoint;
        }
        return face.vertexCoord.length < POSITION_SIZE ? undefined : this.computeFaceMiddleOfCoordinates(face.vertexCoord) as Base.Point3;
    }

    /**
     * Compute the center position of a face
     * @param vertexCoordVec - Array of vertex coordinates
     * @returns Center point of the face
     */
    computeFaceMiddlePos(vertexCoordVec: number[][]): number[] {
        let x = 0;
        let y = 0;
        let z = 0;

        let realLength = 0;
        vertexCoordVec.forEach(v => {
            x += v[0]!;
            y += v[1]!;
            z += v[2]!;
            realLength++;
        });

        return [x / realLength, y / realLength, z / realLength];
    }

    /**
     * Resolve a color for a specific entity index based on the color mapping strategy
     * @param colors - Single color string or array of colors
     * @param entityIndex - Index of the entity that needs a color
     * @param totalEntities - Total number of entities being drawn
     * @param strategy - Color mapping strategy to use
     * @returns Resolved color for the entity
     */
    protected resolveColorForEntity(
        colors: string | string[],
        entityIndex: number,
        totalEntities: number,
        strategy: Base.colorMapStrategyEnum = Base.colorMapStrategyEnum.lastColorRemainder
    ): string {
        if (!Array.isArray(colors)) {
            return colors;
        }
        
        if (colors.length === 0) {
            return DEFAULT_COLORS.FACE;
        }
        
        if (colors.length === 1) {
            return colors[0]!;
        }
        
        if (colors.length >= totalEntities) {
            return colors[entityIndex]!;
        }
        
        switch (strategy) {
            case Base.colorMapStrategyEnum.firstColorForAll:
                return colors[0]!;
                
            case Base.colorMapStrategyEnum.lastColorRemainder:
                return entityIndex < colors.length ? colors[entityIndex]! : colors[colors.length - 1]!;
                
            case Base.colorMapStrategyEnum.repeatColors:
                return colors[entityIndex % colors.length]!;
                
            case Base.colorMapStrategyEnum.reversedColors: {
                const cycleLength = (colors.length - 1) * 2;
                if (cycleLength <= 0) {
                    return colors[0]!;
                }
                const position = entityIndex % cycleLength;
                if (position < colors.length) {
                    return colors[position]!;
                } else {
                    return colors[cycleLength - position]!;
                }
            }
                
            default:
                return entityIndex < colors.length ? colors[entityIndex]! : colors[colors.length - 1]!;
        }
    }

    /**
     * Resolve all colors for a set of entities based on the color mapping strategy
     * @param colors - Single color string or array of colors
     * @param totalEntities - Total number of entities being drawn
     * @param strategy - Color mapping strategy to use
     * @returns Array of colors, one for each entity
     */
    protected resolveAllColors(
        colors: string | string[],
        totalEntities: number,
        strategy: Base.colorMapStrategyEnum = Base.colorMapStrategyEnum.lastColorRemainder
    ): string[] {
        const result: string[] = [];
        for (let i = 0; i < totalEntities; i++) {
            result.push(this.resolveColorForEntity(colors, i, totalEntities, strategy));
        }
        return result;
    }

    /**
     * Convert RGB values (0-255) to hex color string
     * @param r - Red component (0-255)
     * @param g - Green component (0-255)
     * @param b - Blue component (0-255)
     * @returns Hex color string (e.g., "#ff0000")
     */
    protected colorToHex(r: number, g: number, b: number): string {
        const toHex = (n: number): string => {
            const clamped = Math.min(CHANNEL_MAX, Math.max(0, Math.round(n)));
            const hex = clamped.toString(HEXADECIMAL);
            return hex.length === 1 ? "0" + hex : hex;
        };
        return "#" + toHex(r) + toHex(g) + toHex(b);
    }

    /**
     * Convert normalized RGB values (0-1) to hex color string
     * @param r - Red component (0-1)
     * @param g - Green component (0-1)
     * @param b - Blue component (0-1)
     * @returns Hex color string (e.g., "#ff0000")
     */
    protected normalizedColorToHex(r: number, g: number, b: number): string {
        return this.colorToHex(r * CHANNEL_MAX, g * CHANNEL_MAX, b * CHANNEL_MAX);
    }

    /**
     * Convert hex color string to RGB object
     * @param hex - Hex color string (e.g., "#ff0000" or "ff0000")
     * @returns RGB object with values 0-1, or null if invalid
     */
    protected hexToRgb(hex: string): Base.ColorRGB | null {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        if (result) {
            return {
                r: parseInt(result[1]!, HEXADECIMAL) / CHANNEL_MAX,
                g: parseInt(result[2]!, HEXADECIMAL) / CHANNEL_MAX,
                b: parseInt(result[3]!, HEXADECIMAL) / CHANNEL_MAX
            };
        }
        return null;
    }

    /**
     * Normalize color input to hex string with validation
     * @param color - Color as number array [r,g,b], hex string, or undefined
     * @param fallback - Fallback color if input is invalid
     * @returns Normalized hex color string
     */
    protected normalizeColor(color: number[] | string | undefined, fallback: string): string {
        if (!color) {
            return fallback;
        }

        if (Array.isArray(color)) {
            if (color.length < RGB_SIZE) {
                console.warn(`Invalid color array length: ${color.length}, expected at least 3. Using fallback: ${fallback}`);
                return fallback;
            }
            const components = [color[0]!, color[1]!, color[2]!];
            if (components.some((component) => !(component >= 0 && component <= 1))) {
                console.warn(`Colour components are normalized to 0-1, and [${components.join(", ")}] is outside that range. Values are clamped; divide by 255 if these are byte values.`);
            }
            return this.normalizedColorToHex(components[0]!, components[1]!, components[2]!);
        }

        if (typeof color === "string") {
            if (!/^#?[0-9A-F]{6}$/i.test(color)) {
                console.warn(`Invalid hex color: ${color}. Using fallback: ${fallback}`);
                return fallback;
            }
            return color.startsWith("#") ? color : `#${color}`;
        }

        console.warn(`Unknown color format: ${typeof color}. Using fallback: ${fallback}`);
        return fallback;
    }

    /**
     * Generate a unique key for material caching
     * Uses fixed decimal precision to handle floating-point comparison
     * @param hex - Hex color string
     * @param alpha - Alpha value (0-1)
     * @param zOffset - Z-offset value for depth bias
     * @param unlit - Whether the material is unlit (no lighting)
     * @returns Unique cache key
     */
    protected getMaterialKey(hex: string, alpha: number, zOffset: number, unlit = false): string {
        const normalizedAlpha = alpha.toFixed(CACHE_CONFIG.ALPHA_PRECISION);
        const unlitSuffix = unlit ? "-unlit" : "";
        return `${hex}-${normalizedAlpha}-${zOffset}${unlitSuffix}`;
    }

    /**
     * Compute a signature string representing polyline structure
     * This is used to determine if existing geometry can be updated
     * @param polylinePoints - Array of polylines
     * @returns Signature string
     */
    protected computePolylineSignature(polylinePoints: Base.Vector3[][]): string {
        return polylinePoints.map(line => line.length).join(",");
    }

    /**
     * Compute arrow head lines for a polyline based on its last segment direction.
     * Creates 4 lines in 3D space forming an arrow head pointing in the direction of the polyline.
     * The arrow is constructed using two perpendicular planes through the direction vector.
     * 
     * @param polylinePoints - Array of points forming the polyline [x,y,z][]
     * @param arrowSize - Length of the arrow head lines
     * @param arrowAngleDeg - Angle of the arrow head in degrees (from direction vector)
     * @returns Array of 4 line segments, each as [[startX, startY, startZ], [endX, endY, endZ]], or empty array if not enough points
     */
    protected computeArrowHeadLines(
        polylinePoints: Base.Point3[],
        arrowSize: number,
        arrowAngleDeg: number
    ): Base.Point3[][] {
        if (polylinePoints.length < 2 || arrowSize <= 0) {
            return [];
        }

        const endPoint = polylinePoints[polylinePoints.length - 1]!;
        const prevPoint = polylinePoints[polylinePoints.length - 2]!;
        const toEnd = subtract3(endPoint, prevPoint);
        const length = length3(toEnd);
        if (length < SHORTEST_ARROW_RUN) {
            return [];
        }
        const direction = scale3(toEnd, 1 / length);
        const angle = radiansOf(arrowAngleDeg);
        const reference: Base.Vector3 = Math.abs(direction[1]) > NEARLY_UPRIGHT ? [1, 0, 0] : [0, 1, 0];
        const sideways = unitOf(cross3(direction, reference))!;
        const upwards = unitOf(cross3(direction, sideways))!;
        const back = subtract3(endPoint, scale3(direction, arrowSize * Math.cos(angle)));
        const spread = arrowSize * Math.sin(angle);
        return [sideways, upwards].flatMap((across): Base.Point3[][] => [
            [endPoint, add3(back, scale3(across, spread))],
            [endPoint, subtract3(back, scale3(across, spread))],
        ]);
    }

    /**
     * Compute arrow head lines for multiple polylines
     * @param polylines - Array of polylines, each as array of points
     * @param arrowSize - Length of the arrow head lines
     * @param arrowAngleDeg - Angle of the arrow head in degrees
     * @returns Array of all arrow line segments from all polylines
     */
    protected computeArrowHeadLinesForPolylines(
        polylines: Base.Point3[][],
        arrowSize: number,
        arrowAngleDeg: number
    ): Base.Point3[][] {
        const allArrowLines: Base.Point3[][] = [];
        
        for (const polyline of polylines) {
            const arrowLines = this.computeArrowHeadLines(polyline, arrowSize, arrowAngleDeg);
            allArrowLines.push(...arrowLines);
        }
        
        return allArrowLines;
    }

    /**
     * Convert arrow lines to flat polyline format for rendering
     * Each arrow line is converted to a 2-point polyline (start and end)
     * @param arrowLines - Array of line segments [[start], [end]]
     * @returns Array of polylines suitable for drawing
     */
    protected arrowLinesToPolylines(arrowLines: Base.Point3[][]): Base.Point3[][] {
        return arrowLines;
    }

    /**
     * Process polyline points, handling closed polylines by adding first point to end
     * @param polylines - Array of polylines
     * @returns Array of processed point arrays
     */
    protected processPolylinePoints(polylines: Base.Polyline3[]): Base.Point3[][] {
        return polylines.map(polyline => {
            const points = polyline.points ? [...polyline.points] : [];
            
            if (polyline.isClosed && points.length > 0) {
                points.push(points[0]!);
            }
            
            return points;
        });
    }

    /**
     * Compute smooth vertex normals for a mesh when normals are not provided
     * Uses cross product of edge vectors and accumulates per-vertex
     * @param positions - Flat array of vertex positions [x,y,z,x,y,z,...]
     * @param indices - Triangle indices
     * @returns Flat array of normals [nx,ny,nz,nx,ny,nz,...]
     */
    protected computeNormals(positions: number[], indices: number[]): number[] {
        return computeVertexNormals(positions, indices);
    }

    /**
     * Expand indexed mesh to non-indexed (flat shaded) mesh with per-face normals
     * This creates unique vertices for each face, allowing flat shading
     * @param positions - Flat array of vertex positions [x,y,z,x,y,z,...]
     * @param indices - Triangle indices
     * @returns Object with expanded positions, new sequential indices, and flat normals
     */
    protected expandToFlatShaded(positions: number[], indices: number[]): FlatShadedMesh {
        const expandedPositions: number[] = [];
        const expandedNormals: number[] = [];
        const expandedIndices: number[] = [];
        
        for (let i = 0; i < indices.length; i += TRIANGLE_CORNERS) {
            const i0 = indices[i]!;
            const i1 = indices[i + 1]!;
            const i2 = indices[i + 2]!;
            
            const v0x = positions[i0 * POSITION_SIZE]!;
            const v0y = positions[i0 * POSITION_SIZE + 1]!;
            const v0z = positions[i0 * POSITION_SIZE + 2]!;
            
            const v1x = positions[i1 * POSITION_SIZE]!;
            const v1y = positions[i1 * POSITION_SIZE + 1]!;
            const v1z = positions[i1 * POSITION_SIZE + 2]!;
            
            const v2x = positions[i2 * POSITION_SIZE]!;
            const v2y = positions[i2 * POSITION_SIZE + 1]!;
            const v2z = positions[i2 * POSITION_SIZE + 2]!;
            
            const across = cross3(subtract3([v1x, v1y, v1z], [v0x, v0y, v0z]), subtract3([v2x, v2y, v2z], [v0x, v0y, v0z]));
            const [nx, ny, nz] = unitOf(across) ?? across;
            
            const baseIndex = expandedPositions.length / POSITION_SIZE;
            
            expandedPositions.push(v0x, v0y, v0z);
            expandedPositions.push(v1x, v1y, v1z);
            expandedPositions.push(v2x, v2y, v2z);
            
            expandedNormals.push(nx, ny, nz);
            expandedNormals.push(nx, ny, nz);
            expandedNormals.push(nx, ny, nz);
            
            expandedIndices.push(baseIndex, baseIndex + 1, baseIndex + 2);
        }
        
        return {
            positions: expandedPositions,
            indices: expandedIndices,
            normals: expandedNormals
        };
    }

    /**
     * Whether a transform mirrors what it places, as a JSCAD mirror does: the determinant of its
     * turn-and-scale part is negative, so it cannot be taken apart into a turn and positive scales.
     * @param transform - A 4 x 4 matrix, column-major
     * @returns True when the transform mirrors
     */
    protected mirrors(transform: readonly number[]): boolean {
        return linearDeterminant(transform) < 0;
    }

    /**
     * The sharp angle to ask the Manifold worker for: the drawing's `minSharpAngle` when normals are
     * computed, and 0, which shades every face flat, when they are not.
     * @param options - The drawing's shading options
     * @returns The angle in degrees
     */
    protected manifoldSharpAngle(options: ManifoldShadingOptions): number {
        return options.computeNormals ? options.minSharpAngle : 0;
    }

    /**
     * Turns a Manifold mesh into positions, normals and triangles to draw, with texture coordinates
     * when the mesh carries them after its normals. The normals are the ones the worker computed
     * after each position; a worker from a release before it could do so sends none, and they are
     * then computed here by the same rule, smooth across edges flatter than `minSharpAngle`.
     * @param mesh - The mesh as the worker sent it
     * @param minSharpAngle - The angle in degrees above which an edge stays sharp
     * @returns The positions, normals, triangle indices and texture coordinates
     */
    protected manifoldMeshAttributes(mesh: ManifoldVertexData, minSharpAngle: number): ManifoldMeshAttributes {
        const numProp = mesh.numProp || POSITION_SIZE;
        const count = mesh.vertProperties.length / numProp;
        const positions = numProp === POSITION_SIZE ? mesh.vertProperties : new Float32Array(count * POSITION_SIZE);
        const normals = numProp >= WITH_NORMALS ? new Float32Array(count * POSITION_SIZE) : undefined;
        const uvs = numProp >= WITH_NORMALS + UV_SIZE ? new Float32Array(count * UV_SIZE) : undefined;
        if (numProp !== POSITION_SIZE) {
            for (let vertex = 0; vertex < count; vertex++) {
                for (let axis = 0; axis < POSITION_SIZE; axis++) {
                    positions[vertex * POSITION_SIZE + axis] = mesh.vertProperties[vertex * numProp + axis]!;
                    if (normals) {
                        normals[vertex * POSITION_SIZE + axis] = mesh.vertProperties[vertex * numProp + POSITION_SIZE + axis]!;
                    }
                }
                if (uvs) {
                    uvs[vertex * UV_SIZE] = mesh.vertProperties[vertex * numProp + WITH_NORMALS]!;
                    uvs[vertex * UV_SIZE + 1] = mesh.vertProperties[vertex * numProp + WITH_NORMALS + 1]!;
                }
            }
        }
        if (!normals) {
            return creasedMesh(positions, mesh.triVerts, minSharpAngle);
        }
        return uvs ? { positions, normals, indices: mesh.triVerts, uvs } : { positions, normals, indices: mesh.triVerts };
    }

    /**
     * Turns an indexed mesh into the vertex data a Manifold mesh is drawn from, after checking that it
     * can be drawn: its positions alone when it has no normals, three numbers per vertex, and its
     * positions followed by its normals when it has them, six numbers per vertex. The triangles keep
     * the mesh's winding, counter-clockwise seen from the side they face, as a Manifold mesh's do. The
     * mesh handed over is left as it is.
     * @param mesh - The indexed mesh as the caller hands it over
     * @param name - How an error names the mesh, such as "Indexed mesh 2" for the third of a list
     * @returns New vertex data
     * @throws Error when the mesh cannot be drawn, naming what is wrong with it
     * @beta
     */
    protected indexedMeshVertexData(mesh: Base.IndexedMesh, name?: string): ManifoldVertexData {
        checkIndexedMesh(mesh, name);
        const count = mesh.positions.length / POSITION_SIZE;
        const normals = mesh.normals;
        if (normals === undefined) {
            return { numProp: POSITION_SIZE, vertProperties: Float32Array.from(mesh.positions), triVerts: Uint32Array.from(mesh.indices) };
        }
        const numProp = POSITION_SIZE * 2;
        const vertProperties = new Float32Array(count * numProp);
        for (let vertex = 0; vertex < count; vertex++) {
            for (let axis = 0; axis < POSITION_SIZE; axis++) {
                vertProperties[vertex * numProp + axis] = mesh.positions[vertex * POSITION_SIZE + axis]!;
                vertProperties[vertex * numProp + POSITION_SIZE + axis] = normals[vertex * POSITION_SIZE + axis]!;
            }
        }
        return { numProp, vertProperties, triVerts: Uint32Array.from(mesh.indices) };
    }

    /**
     * Joins the pieces of a surface into the typed buffers an engine uploads, in one pass and with no
     * intermediate lists, so a face of any size draws.
     * @param parts - The pieces, each with its own vertices and triangles
     * @param merge - The color size, and whether to turn the normals round and wind the triangles the other way
     * @returns The joined positions, normals, indices and, where the pieces have them, uvs and colors
     */
    protected mergeMeshParts(parts: readonly MeshPart[], merge: MeshMerge = {}): MergedMeshBuffers {
        return mergedMeshBuffers(parts, merge);
    }

    /**
     * The pieces of a surface that can be drawn: a piece that is missing, or that has no positions or
     * no indexes, is left out with a warning, so one corrupted piece does not keep the rest from
     * drawing.
     * @param parts - The pieces as the caller hands them over
     * @returns The pieces to merge
     */
    protected drawableMeshParts(parts: readonly MeshPart[]): MeshPart[] {
        const drawable = parts.filter(part => part?.positions != null && part.indices != null);
        if (drawable.length < parts.length) {
            console.warn("Skipping corrupted mesh item");
        }
        return drawable;
    }

    /**
     * Prepares the back of a surface: its pieces joined, the normals turned round and the triangles
     * wound the other way, so a second mesh shows the back side in its own material.
     * @param meshDataArray - The pieces of the surface
     * @returns The joined buffers of the back side
     */
    protected prepareBackFaceMeshData(meshDataArray: readonly MeshPart[]): MergedMeshBuffers {
        return mergedMeshBuffers(meshDataArray, { flipNormals: true, reverseWinding: true });
    }

    /**
     * Get the default back face color
     * @returns Hex color string for back face
     */
    protected getDefaultBackFaceColor(): string {
        return DEFAULT_COLORS.BACK_FACE;
    }

    /**
     * `options` with `analysisMin` and `analysisMax` set, where they are not finite numbers, to the
     * lowest and highest finite values the faces of all `meshes` carry, so every mesh of a list is
     * colored over the same range. Without such values the options come back as they are.
     * @param options - Drawing options that may give either end of the range
     * @param meshes - Every mesh the options will draw
     * @returns New options with both ends of the range where the meshes give them
     */
    withSurfaceAnalysisRange<T extends Pick<SurfaceAnalysisRangeOptions, "analysisMin" | "analysisMax">>(options: T, meshes: readonly SurfaceAnalysisMesh[]): T {
        const found = finiteRange(meshes);
        if (!found) {
            return options;
        }
        return {
            ...options,
            analysisMin: isFiniteNumber(options.analysisMin) ? options.analysisMin : found.min,
            analysisMax: isFiniteNumber(options.analysisMax) ? options.analysisMax : found.max,
        };
    }

    /**
     * Remembers the range the surface analysis colors of a drawn result run over, so
     * `surfaceAnalysisRangeOf` gives it back. Drawn without an analysis, or with options that lack a
     * finite end of the range, the result forgets a range an earlier draw into it left.
     * @param drawn - What the draw returns
     * @param options - The options it was drawn with, as `withSurfaceAnalysisRange` gives them
     * @returns `drawn`
     */
    keepSurfaceAnalysisRange<T extends object>(drawn: T, options: SurfaceAnalysisRangeOptions): T {
        const min = options.analysisMin;
        const max = options.analysisMax;
        if (options.surfaceAnalysis !== undefined && options.surfaceAnalysis !== Inputs.OCCT.surfaceAnalysisEnum.none && isFiniteNumber(min) && isFiniteNumber(max)) {
            this.analysisRanges.set(drawn, { min, max });
        } else {
            this.analysisRanges.delete(drawn);
        }
        return drawn;
    }

    /**
     * The values the surface analysis colors of something this drawer drew run over, in the units of
     * the analysis: what a legend of the colors shows beside its two ends.
     * @param drawn - What a draw of shapes or of a design build returned
     * @returns The range, or undefined when it was drawn without a surface analysis
     * @beta
     */
    surfaceAnalysisRangeOf(drawn: object): SurfaceAnalysisRange | undefined {
        return this.analysisRanges.get(drawn);
    }

    /**
     * The color of every vertex of every face of `mesh` from its surface analysis, in linear light as
     * the engines read vertex colors. A value runs from blue at `min` through cyan, green and yellow
     * to red at `max`, and is clamped past them; left out, they are the lowest and highest finite
     * values the mesh carries. A NaN value, and every vertex of a face without values, keeps
     * `fallback`.
     * @param mesh - The mesh whose faces carry the values
     * @param fallback - The hex color of a vertex without a value
     * @param min - The value drawn blue
     * @param max - The value drawn red
     * @param components - Three numbers per vertex (red, green, blue), or four with an alpha of 1
     * @returns One list of colors per face, or undefined when no face carries values
     */
    protected surfaceAnalysisColors(mesh: SurfaceAnalysisMesh, fallback: string, min: number | undefined, max: number | undefined, components: ColorSize): number[][] | undefined {
        const faces = mesh.faceList ?? [];
        if (!faces.some(face => face.analysisValues !== undefined)) {
            return undefined;
        }
        const found = finiteRange([mesh]);
        const low = isFiniteNumber(min) ? min : found?.min ?? 0;
        const high = isFiniteNumber(max) ? max : found?.max ?? 0;
        const plain = this.hexToRgb(this.normalizeColor(fallback, DEFAULT_COLORS.FACE))!;
        const fallbackColor = [plain.r, plain.g, plain.b].map(srgbToLinear);
        return faces.map(face => {
            const count = Math.floor(face.vertexCoord.length / POSITION_SIZE);
            const colors = new Array<number>(count * components);
            for (let vertex = 0; vertex < count; vertex++) {
                const value = face.analysisValues?.[vertex];
                const color = typeof value === "number" && !Number.isNaN(value) ? rampColor(rampPlace(value, low, high)).map(srgbToLinear) : fallbackColor;
                for (let channel = 0; channel < RGB_SIZE; channel++) {
                    colors[vertex * components + channel] = color[channel]!;
                }
                if (components === RGBA_SIZE) {
                    colors[vertex * components + ALPHA_AT] = 1;
                }
            }
            return colors;
        });
    }
}
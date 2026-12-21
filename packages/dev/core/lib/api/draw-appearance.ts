import type * as Inputs from "./inputs";
import type * as Models from "./models";
import { mergedMeshBuffers } from "./mesh-buffers";
import type { LookMeshMerge, MeshMerge, MeshPart } from "./draw-helper-types";
import { lookMapsKeyOf, lookUvsOf } from "./draw-look-maps";
import { decalMeshesOf } from "./draw-decals";
import type { DecalMesh, DecalSpan } from "./draw-decals-types";

/**
 * A kernel shape with the looks to draw it in: a base look for the whole shape and groups of faces
 * that override it. A part that `occt.design.build` returns is one already, and so is a shape with
 * roles, such as a sheet metal part, which takes the colors of the options; a script can write one by
 * hand to color some faces of any shape.
 */
export interface ShapeWithAppearance {
    /** The shape to draw, as the Bitbybit OCCT Kernel returns it. */
    shape: Inputs.OCCT.TopoDSShapePointer;
    /**
     * How the shape looks. Each `faces` entry gives its values to the faces it lists, numbered as
     * `shapes.face.getFaces` numbers them, and each `edges` entry its color to the edges it lists, as
     * `shapes.edge.getEdges` numbers them; left out, the shape takes the colors of the options.
     */
    appearance?: Models.OCCT.DesignBuiltAppearance | undefined;
}

/**
 * How a set of faces is drawn: a color, a metalness and a roughness from 0 to 1, an opacity, the
 * color the faces give off with its strength, and the images they draw with how those are laid on
 * them. Left out, metalness and roughness take the renderer's defaults for kernel shapes, the faces
 * give off nothing and draw no images.
 */
export interface FaceLook {
    color: string;
    metallic?: number | undefined;
    roughness?: number | undefined;
    opacity: number;
    emissive?: string | undefined;
    emissiveStrength?: number | undefined;
    /**
     * The images the faces draw.
     * Experimental: its shape may still change.
     * @beta
     */
    maps?: Models.OCCT.DesignBuiltMaps | undefined;
    /**
     * How the images are laid on the faces.
     * Experimental: its shape may still change.
     * @beta
     */
    mapping?: Models.OCCT.DesignBuiltMapping | undefined;
}

/** A look, the key that every equal look shares, and the faces that wear it. */
export interface LookGroup {
    key: string;
    look: FaceLook;
    faces: number[];
}

/** Where the triangles of one face sit in an index buffer: `start` and `count` in indices. */
export interface FaceRange {
    face: number;
    start: number;
    count: number;
}

/**
 * The faces of one look as flat arrays a renderer uploads, and where each face's triangles are.
 * `uvs`, two numbers per vertex, is there only when the look draws images.
 */
export interface LookMesh {
    group: LookGroup;
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
    uvs?: Float32Array | undefined;
    faceRanges: FaceRange[];
}

/** Where the faces of one look sit in a mesh that holds every look: a start and a count of its vertices and of its indices. */
export interface LookSpan {
    group: LookGroup;
    vertexStart: number;
    vertexCount: number;
    indexStart: number;
    indexCount: number;
}

/**
 * The faces of every look in one set of flat arrays a renderer uploads, look after look, then the
 * decals, with where each look, each decal and each face's triangles are. `uvs`, two numbers per
 * vertex, is there only when a look draws images or a decal is drawn, and holds zeros on the faces
 * of the looks that draw none.
 */
export interface LookedMesh {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
    uvs?: Float32Array | undefined;
    looks: LookSpan[];
    faceRanges: FaceRange[];
    /**
     * Where each decal sits, after the looks; there only when a decal is drawn.
     * Experimental: its shape may still change.
     * @beta
     */
    decals?: DecalSpan[] | undefined;
}

/** Where the segments of one edge sit among the segments of a shape: `start` and `count` in segments. */
export interface EdgeRange {
    edge: number;
    start: number;
    count: number;
}

/** The edges of a shape as segments, six numbers each (the start point, then the end point), and where each edge's segments are. */
export interface EdgeSegments {
    positions: Float32Array;
    edgeRanges: EdgeRange[];
}

/** Where a built part is placed: the path of the component that places it and its world matrix, column-major 4 x 4. */
export interface PartPlacement {
    path: string;
    world: readonly number[];
}

/**
 * The faces of a mesh, as `shapeToMesh` and `shapeToMeshBuffers` return them: positions, normals
 * and triangles, and the texture coordinates and surface analysis values a face may also carry.
 */
export interface LookMeshSource {
    faceList: readonly {
        faceIndex: number;
        vertexCoord: ArrayLike<number>;
        normalCoord: ArrayLike<number>;
        triIndexes: ArrayLike<number>;
        uvs?: ArrayLike<number> | undefined;
        analysisValues?: ArrayLike<number> | undefined;
    }[];
}

/** The edges of a mesh, as `shapeToMesh` returns them. */
export interface EdgeSource {
    edgeList: readonly {
        edgeIndex: number;
        vertexCoord: readonly (readonly number[] | undefined)[];
    }[];
}

/**
 * The iso curves a mesh may carry, as `shapeToMesh` returns them with iso curves asked for: each a
 * list of points.
 */
export interface IsoCurveSource {
    isoCurveList?: readonly (readonly (readonly number[])[])[] | undefined;
}

/**
 * The faces of a mesh in one set of flat arrays a renderer uploads, with a color for every vertex,
 * and where each face's triangles are.
 * @beta
 */
export interface ColoredMesh {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
    /** Three or four numbers per vertex, as the merge asked; left out when the colors given do not fit the faces. */
    colors?: Float32Array | undefined;
    faceRanges: FaceRange[];
}

/** The drawing options that decide how a design build looks, as a renderer resolves them. */
export interface DesignLookOptions {
    drawFaces: boolean;
    drawEdges: boolean;
    faceColour: string;
    faceOpacity: number;
    edgeColour: string;
    edgeContrast?: number | undefined;
    wireColour?: string | undefined;
    edgeWidth: number;
    edgeOpacity: number;
    /** The surface analysis value drawn blue; left out, the lowest the parts carry. */
    analysisMin?: number | undefined;
    /** The surface analysis value drawn red; left out, the highest the parts carry. */
    analysisMax?: number | undefined;
    /** Whether each face's iso curves are drawn. */
    drawIsoCurves?: boolean | undefined;
    /** The color of the iso curves, read only when they are drawn. */
    isoCurvesColour?: string | undefined;
    /** The coordinate system the drawing is shown in, which decides how images are laid; left out, the scene's. */
    shownIn?: Inputs.Base.coordinateSystemEnum | undefined;
}

/** Parts by id and the components that place them; a build without components places each part once, where it was made. */
export interface PlacementSource {
    parts: readonly { id: string }[];
    components?: readonly {
        path: string;
        part?: string | undefined;
        world: readonly number[];
    }[] | undefined;
}

type LookValues = {
    color?: string | undefined;
    metallic?: number | undefined;
    roughness?: number | undefined;
    opacity?: number | undefined;
    emissive?: string | undefined;
    emissiveStrength?: number | undefined;
    maps?: Models.OCCT.DesignBuiltMaps | undefined;
    mapping?: Models.OCCT.DesignBuiltMapping | undefined;
};

const POSITION_SIZE = 3;

const WHITE = "#ffffff";

const IDENTITY: readonly number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const EIGHT_DIGIT_COLOR = /^#[0-9a-fA-F]{8}$/;

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const LUMINANCE = [0.2126, 0.7152, 0.0722] as const;

function lookKey(look: FaceLook): string {
    const plain = `${look.color}|${look.metallic ?? ""}|${look.roughness ?? ""}|${look.opacity}|${look.emissive ?? ""}|${look.emissiveStrength ?? ""}`;
    return look.maps === undefined ? plain : `${plain}|${lookMapsKeyOf(look)}`;
}

function lookOver(values: LookValues | undefined, under: FaceLook): FaceLook {
    const look: FaceLook = {
        color: (values?.color ?? (values?.maps?.baseColor === undefined ? under.color : WHITE)).toLowerCase(),
        opacity: values?.opacity ?? under.opacity,
    };
    const metallic = values?.metallic ?? (values?.maps?.orm === undefined ? under.metallic : 1);
    const roughness = values?.roughness ?? (values?.maps?.orm === undefined ? under.roughness : 1);
    const emissive = values?.emissive?.toLowerCase() ?? (values?.maps?.emissive === undefined ? under.emissive : WHITE);
    const emissiveStrength = values?.emissiveStrength ?? under.emissiveStrength;
    const maps = values?.maps ?? under.maps;
    const mapping = values?.mapping ?? under.mapping;
    if (maps !== undefined) {
        look.maps = maps;
    }
    if (mapping !== undefined) {
        look.mapping = mapping;
    }
    if (metallic !== undefined) {
        look.metallic = metallic;
    }
    if (roughness !== undefined) {
        look.roughness = roughness;
    }
    if (emissive !== undefined) {
        look.emissive = emissive;
    }
    if (emissiveStrength !== undefined) {
        look.emissiveStrength = emissiveStrength;
    }
    return look;
}

/**
 * The looks the faces of a shape wear, each with the faces that wear it: the base look first, then
 * every other look in the order its first face comes. Faces take the values of the last `faces`
 * entry that lists them over the base look; a face the mesh does not have is left out, and so is a
 * look that no face wears. A look whose own values give a base color image and no color is white,
 * one giving an occlusion-roughness-metalness image and no metalness or roughness takes 1 for
 * them, and one giving an emissive image and no emissive color gives off white, so the images show
 * as they are; a look that gives no images takes those of the part, with their mapping, and one
 * that gives images of its own takes only the values the part gives, not those its images give it.
 * An entry that names the `material` its faces wear lies over `fallbackColor` instead, taking
 * nothing of the part's look.
 * @param appearance - The appearance of the shape, or undefined for one look in `fallbackColor`
 * @param faces - The indexes of the faces the mesh has
 * @param fallbackColor - The color of faces the appearance gives none
 * @returns The looks with their faces
 */
export function lookGroupsOf(appearance: Models.OCCT.DesignBuiltAppearance | undefined, faces: readonly number[], fallbackColor: string): LookGroup[] {
    const plain: FaceLook = { color: fallbackColor, opacity: 1 };
    const base = lookOver(appearance, plain);
    const bare = appearance?.maps === undefined ? base : lookOver({ ...appearance, maps: undefined }, plain);
    const lookOfFace = new Map<number, FaceLook>();
    for (const entry of appearance?.faces ?? []) {
        const look = lookOver(entry, entry.material !== undefined ? plain : entry.maps === undefined ? base : bare);
        for (const face of entry.indexes) {
            lookOfFace.set(face, look);
        }
    }
    const baseKey = lookKey(base);
    const groups = new Map<string, LookGroup>([[baseKey, { key: baseKey, look: base, faces: [] }]]);
    for (const face of faces) {
        const look = lookOfFace.get(face) ?? base;
        const key = lookKey(look);
        const group = groups.get(key);
        if (group) {
            group.faces.push(face);
        } else {
            groups.set(key, { key, look, faces: [face] });
        }
    }
    return [...groups.values()].filter(group => group.faces.length > 0);
}

/**
 * The look of a shape drawn as one surface, such as a Manifold solid: the appearance's own values
 * over `fallbackColor`, as `lookGroupsOf` gives its base look. Its `faces`, `edges` and `decals`
 * are not read.
 * Experimental: what it takes and returns may still change.
 * @param appearance - The appearance
 * @param fallbackColor - The color when the appearance gives none
 * @returns The look
 * @beta
 */
export function baseLookOf(appearance: Models.OCCT.DesignBuiltAppearance, fallbackColor: string): FaceLook {
    return lookOver(appearance, { color: fallbackColor, opacity: 1 });
}

/**
 * The looks of a mesh made from an assembly document, from its color groups: a key of eight hex
 * digits (`#rrggbbaa`) gives its last two as the opacity. Faces in no group take `fallbackColor`.
 * @param colorGroups - The faces of each color, as `docToMesh` returns them
 * @param faces - The indexes of the faces the mesh has
 * @param fallbackColor - The color of faces in no group
 * @returns The looks with their faces
 */
export function lookGroupsOfColors(colorGroups: Readonly<Record<string, readonly number[]>>, faces: readonly number[], fallbackColor: string): LookGroup[] {
    const entries = Object.entries(colorGroups).map(([color, indexes]) => EIGHT_DIGIT_COLOR.test(color)
        ? { indexes: [...indexes], color: color.slice(0, 7), opacity: parseInt(color.slice(7, 9), 16) / 255 }
        : { indexes: [...indexes], color });
    return lookGroupsOf({ faces: entries }, faces, fallbackColor);
}

/**
 * The color of each edge of a shape, in the order of `edges`. The last `edges` entry that lists an
 * edge decides it: its color, or the appearance's `edgeColor` when it gives none. An edge no entry
 * lists takes `edgeColor`, and without one `fallbackColor`.
 * @param appearance - The appearance of the shape, or undefined for every edge in `fallbackColor`
 * @param edges - The indexes of the edges the mesh has
 * @param fallbackColor - The color of edges the appearance gives none
 * @returns One lowercase color per edge
 */
export function edgeColorsOf(appearance: Models.OCCT.DesignBuiltAppearance | undefined, edges: readonly number[], fallbackColor: string): string[] {
    const base = (appearance?.edgeColor ?? fallbackColor).toLowerCase();
    const colorOfEdge = new Map<number, string>();
    for (const entry of appearance?.edges ?? []) {
        const color = entry.color?.toLowerCase() ?? base;
        for (const edge of entry.indexes) {
            colorOfEdge.set(edge, color);
        }
    }
    return edges.map(edge => colorOfEdge.get(edge) ?? base);
}

/**
 * A color for edges on faces of `color`: moved toward black when the color is light and toward
 * white when it is dark, by `contrast` from 0, the color itself, to 1, black or white. A color is
 * light when its luminance is above one half.
 * @param color - The color of the faces, as `#rgb`, `#rrggbb` or `#rrggbbaa`, whose alpha is ignored
 * @param contrast - How far to move it, from 0 to 1; a value outside is clamped
 * @returns The edge color, as lowercase `#rrggbb`
 */
export function contrastColor(color: string, contrast: number): string {
    if (!HEX_COLOR.test(color)) {
        throw new Error(`The color ${color} is not a hex color, so no edge color can be derived from it.`);
    }
    const digits = color.length === 4 ? [...color.slice(1)].map(digit => digit + digit).join("") : color.slice(1, 7);
    const channels = [0, 2, 4].map(start => parseInt(digits.slice(start, start + 2), 16) / 255);
    const amount = Math.min(1, Math.max(0, Number.isFinite(contrast) ? contrast : 0));
    const luminance = channels.reduce((sum, channel, index) => sum + channel * LUMINANCE[index]!, 0);
    const target = luminance > 0.5 ? 0 : 1;
    return `#${channels.map(channel => Math.round((channel + (target - channel) * amount) * 255).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * The color of the edges nothing else colors: `wireColour` when it is given and no faces are drawn
 * with them, otherwise `edgeColour`, or, when `edgeContrast` is given, the color of their faces moved
 * by it as `contrastColor` moves it.
 * @param faceColor - The color of the faces the edges bound
 * @param edgeColour - The edge color of the drawing options
 * @param edgeContrast - The edge contrast of the drawing options, if any
 * @param wireColour - The wire color of the drawing options, if any
 * @param facesDrawn - Whether faces are drawn with the edges
 * @returns The edge color
 */
export function defaultEdgeColor(faceColor: string, edgeColour: string, edgeContrast: number | undefined, wireColour?: string, facesDrawn = true): string {
    if (!facesDrawn && wireColour !== undefined) {
        return wireColour;
    }
    return edgeContrast === undefined ? edgeColour : contrastColor(faceColor, edgeContrast);
}

type LookMeshFace = LookMeshSource["faceList"][number];

function facesOfLooks(mesh: LookMeshSource, groups: readonly LookGroup[]): LookMeshFace[][] {
    const facesOf = new Map<number, LookMeshFace[]>();
    for (const face of mesh.faceList) {
        const sharing = facesOf.get(face.faceIndex);
        if (sharing) {
            sharing.push(face);
        } else {
            facesOf.set(face.faceIndex, [face]);
        }
    }
    const taken = new Map<number, number>();
    return groups.map(group => group.faces.flatMap(index => {
        const next = taken.get(index) ?? 0;
        const face = facesOf.get(index)?.[next];
        if (face === undefined) {
            return [];
        }
        taken.set(index, next + 1);
        return [face];
    }));
}

function meshPartOf(face: LookMeshFace): MeshPart {
    return { positions: face.vertexCoord, normals: face.normalCoord, indices: face.triIndexes };
}

function faceRangesOf(faces: readonly LookMeshFace[]): FaceRange[] {
    let start = 0;
    return faces.map((face): FaceRange => {
        const range = { face: face.faceIndex, start, count: face.triIndexes.length };
        start += face.triIndexes.length;
        return range;
    });
}

/**
 * The faces of each look merged into flat arrays, in the order of `groups`, with where each face's
 * triangles are. Indices count from the first vertex of their look. With `flipNormals` and
 * `reverseWinding` the arrays are the back of the faces, for a renderer that draws it apart. A look
 * that draws images carries texture coordinates, laid as `lookUvsOf` lays them, for a left-handed
 * scene with `leftHanded`.
 * @param mesh - The mesh whose faces are merged
 * @param groups - The looks and their faces
 * @param merge - Whether to turn the normals round, wind every triangle the other way and lay images for a left-handed scene
 * @returns One merged mesh per look
 */
export function lookMeshesOf(mesh: LookMeshSource, groups: readonly LookGroup[], merge: LookMeshMerge = {}): LookMesh[] {
    const faces = facesOfLooks(mesh, groups);
    return groups.map((group, at) => {
        const present = faces[at]!;
        const { positions, normals, indices } = mergedMeshBuffers(present.map(meshPartOf), merge);
        const uvs = lookUvsOf([{ look: group.look, faces: present }], merge.leftHanded === true);
        return { group, positions, normals, indices, ...(uvs === undefined ? {} : { uvs }), faceRanges: faceRangesOf(present) };
    });
}

/**
 * The faces of every look merged in one pass into one set of flat arrays, for a renderer that draws
 * a shape's looks as parts of one mesh: the looks in the order of `groups`, each look's faces in its
 * order, with where each look's vertices and indices sit and where each face's triangles are,
 * counted from the start of the whole mesh. A look whose faces hold no triangles is left out, since
 * nothing would wear its material. With `reverseWinding` every triangle is wound the other way, for
 * an engine that reads them clockwise; with `flipNormals` the normals are turned round, as the back
 * of the faces needs them, and otherwise they stay as the faces give them. When a look draws images
 * the mesh carries texture coordinates, laid as `lookUvsOf` lays them, the same on either side, for
 * a left-handed scene with `leftHanded`. The `decals` follow the looks, laid as `decalMeshesOf` lays
 * them and wound as the faces are, each with its span, and their triangles join the ranges of the
 * faces they lie on, so what finds a face by a triangle finds the face under a decal.
 * @param mesh - The mesh whose faces are merged
 * @param groups - The looks and their faces
 * @param winding - Whether to wind every triangle the other way, whether to turn the normals round and whether to lay images for a left-handed scene
 * @param decals - The decals to draw on the faces, none when left out
 * @returns The merged mesh, the span of each look and decal it holds and the range of each face
 */
export function lookedMeshOf(mesh: LookMeshSource, groups: readonly LookGroup[], winding: LookMeshMerge = {}, decals: readonly Models.OCCT.DesignBuiltDecal[] = []): LookedMesh {
    const faces = facesOfLooks(mesh, groups);
    const drawn = groups.flatMap((group, at) => faces[at]!.some(face => face.triIndexes.length > 0) ? [{ group, faces: faces[at]! }] : []);
    const drawnFaces = drawn.flatMap(look => look.faces);
    const decalMeshes = decalMeshesOf(mesh, decals, winding.leftHanded === true);
    const { positions, normals, indices, uvs: decalUvs } = mergedMeshBuffers([...drawnFaces.map(meshPartOf), ...decalMeshes], winding);
    let vertexStart = 0;
    let indexStart = 0;
    const looks = drawn.map((look): LookSpan => {
        const span = {
            group: look.group,
            vertexStart,
            vertexCount: look.faces.reduce((sum, face) => sum + face.vertexCoord.length / POSITION_SIZE, 0),
            indexStart,
            indexCount: look.faces.reduce((sum, face) => sum + face.triIndexes.length, 0),
        };
        vertexStart += span.vertexCount;
        indexStart += span.indexCount;
        return span;
    });
    const decalSpans = decalMeshes.map((decal): DecalSpan => {
        const span = { decal: decal.decal, vertexStart, vertexCount: decal.positions.length / POSITION_SIZE, indexStart, indexCount: decal.indices.length };
        vertexStart += span.vertexCount;
        indexStart += span.indexCount;
        return span;
    });
    const lookUvs = lookUvsOf(drawn.map(look => ({ look: look.group.look, faces: look.faces })), winding.leftHanded === true);
    if (decalUvs !== undefined && lookUvs !== undefined) {
        decalUvs.set(lookUvs);
    }
    const uvs = decalUvs ?? lookUvs;
    const faceRanges = [...faceRangesOf(drawnFaces), ...decalFaceRangesOf(decalMeshes, decalSpans)];
    return { positions, normals, indices, ...(uvs === undefined ? {} : { uvs }), looks, faceRanges, ...(decalSpans.length === 0 ? {} : { decals: decalSpans }) };
}

function decalFaceRangesOf(decals: readonly DecalMesh[], spans: readonly DecalSpan[]): FaceRange[] {
    return decals.flatMap((decal, at) => decal.faceRanges.map(range => ({ ...range, start: range.start + spans[at]!.indexStart })));
}

/**
 * The faces of a mesh merged in one pass into one set of flat arrays with a color for every vertex,
 * in the mesh's order, with where each face's triangles are: how a renderer draws a surface
 * analysis, whose colors replace the looks. `colors` holds one list per face, in the order of
 * `faceList`, of `colorSize` numbers per vertex, four unless the merge asks for three; when a list
 * does not fit its face no colors come back. With `reverseWinding` every triangle is wound the other way and with `flipNormals` the
 * normals are turned round, as `lookedMeshOf` does.
 * @param mesh - The mesh whose faces are merged
 * @param colors - The colors of each face's vertices
 * @param merge - The number of color components per vertex, 4 or 3, and the winding
 * @returns The merged mesh and the range of each face
 * @beta
 */
export function coloredMeshOf(mesh: LookMeshSource, colors: readonly ArrayLike<number>[], merge: MeshMerge = {}): ColoredMesh {
    const parts = mesh.faceList.map((face, at): MeshPart => ({ ...meshPartOf(face), colors: colors[at] }));
    const { positions, normals, indices, colors: merged } = mergedMeshBuffers(parts, merge);
    return { positions, normals, indices, colors: merged, faceRanges: faceRangesOf(mesh.faceList) };
}

/**
 * The edges of a mesh as segments between consecutive points of each edge, with where each edge's
 * segments are. A missing point is skipped.
 * @param mesh - The mesh whose edges are cut into segments
 * @returns The segments and the range of each edge
 */
export function edgeSegmentsOf(mesh: EdgeSource): EdgeSegments {
    const points = mesh.edgeList.map(edge => edge.vertexCoord.filter((point): point is readonly number[] => point !== undefined));
    const count = points.reduce((sum, edge) => sum + Math.max(0, edge.length - 1), 0);
    const positions = new Float32Array(count * 6);
    const edgeRanges: EdgeRange[] = [];
    let segment = 0;
    mesh.edgeList.forEach((edge, index) => {
        const edgePoints = points[index]!;
        const start = segment;
        for (let i = 1; i < edgePoints.length; i++) {
            const from = edgePoints[i - 1]!;
            const to = edgePoints[i]!;
            positions.set([from[0] ?? 0, from[1] ?? 0, from[2] ?? 0, to[0] ?? 0, to[1] ?? 0, to[2] ?? 0], segment * 6);
            segment++;
        }
        edgeRanges.push({ edge: edge.edgeIndex, start, count: segment - start });
    });
    return { positions, edgeRanges };
}

/**
 * Where each part is placed, by part id, in the order of the components. A build without components
 * places each of its parts once, at the origin; a part no component places is left out.
 * @param source - The parts and the components that place them
 * @returns The placements of each part
 */
export function partPlacementsOf(source: PlacementSource): Map<string, PartPlacement[]> {
    const placements = new Map<string, PartPlacement[]>();
    if (source.components === undefined) {
        for (const part of source.parts) {
            placements.set(part.id, [{ path: part.id, world: IDENTITY }]);
        }
        return placements;
    }
    for (const component of source.components) {
        if (component.part === undefined) {
            continue;
        }
        const list = placements.get(component.part);
        if (list) {
            list.push({ path: component.path, world: component.world });
        } else {
            placements.set(component.part, [{ path: component.path, world: component.world }]);
        }
    }
    return placements;
}

/** A part of a design build as a drawer reads it: its appearance, its shape's handle and its `shapeHash`. */
export interface DesignDrawnPart {
    appearance?: Models.OCCT.DesignBuiltAppearance | undefined;
    shape?: { hash?: unknown } | undefined;
    shapeHash?: string | undefined;
}

/**
 * What a part's mesh depends on: its `shapeHash`, the same in every build that makes the same shape,
 * or without one the handle of its shape, which no other build shares.
 * @param part - The part
 * @returns The key a drawer keeps the part's mesh under
 */
export function designMeshKeyOf(part: DesignDrawnPart): string {
    return part.shapeHash ?? `handle:${String(part.shape?.hash)}`;
}

/** A mesh the worker made for a design part, as much of it as a cache counts. */
export type DesignMesh = LookMeshSource & EdgeSource & IsoCurveSource;

/** A mesh a drawer keeps for a design part under the part's `shapeHash`, as it hands it out, or as a caller hands it back before the drawer checks it. */
export interface KeptDesignMesh<T = DesignMesh> {
    shapeHash: string;
    mesh: T;
}

/**
 * How many numbers a mesh holds: its vertex, normal, index, texture coordinate and surface analysis
 * data, its edge points and its iso curve points, which is what a cache of meshes weighs it by.
 * @param mesh - The mesh
 * @returns The count of numbers it holds
 */
export function meshNumbersOf(mesh: DesignMesh): number {
    const faces = mesh.faceList.reduce((sum, face) => sum + face.vertexCoord.length + face.normalCoord.length + face.triIndexes.length + (face.uvs?.length ?? 0) + (face.analysisValues?.length ?? 0), 0);
    const edges = mesh.edgeList.reduce((sum, edge) => sum + edge.vertexCoord.length * 3, 0);
    const isoCurves = (mesh.isoCurveList ?? []).reduce((sum, curve) => sum + curve.length * POSITION_SIZE, 0);
    return faces + edges + isoCurves;
}

/**
 * Where a drawer keeps the mesh of a design part across the builds it draws: the part's `shapeHash`
 * with the meshing options, or undefined for a part without a `shapeHash`, whose shape no other build
 * shares.
 * @param part - The part
 * @param meshing - The options the part is meshed with, written out as text
 * @returns The key, or undefined when the mesh is not worth keeping
 */
export function designMeshCacheKeyOf(part: DesignDrawnPart, meshing: string): string | undefined {
    return part.shapeHash === undefined ? undefined : keptMeshKeyOf(part.shapeHash, meshing);
}

/**
 * Where a drawer keeps the mesh of the design part with this `shapeHash`, meshed with these options.
 * @param shapeHash - The part's shape hash, as a design build gives it
 * @param meshing - The options the part is meshed with, written out as text
 * @returns The key
 */
export function keptMeshKeyOf(shapeHash: string, meshing: string): string {
    return `${shapeHash}|${meshing}`;
}

/**
 * The meshes a drawer made for design parts, kept across every build it draws, so a part meshed for
 * one drawn build, such as a preview, is not meshed again for another, such as the model. The least
 * recently used are forgotten beyond `capacity` meshes or `budget` numbers.
 */
export class DesignMeshCache<T extends DesignMesh> {
    /** The most meshes it keeps. */
    readonly capacity: number;
    /** The most numbers its meshes hold together. */
    readonly budget: number;
    private readonly entries = new Map<string, { mesh: T; numbers: number }>();
    private numbers = 0;

    /**
     * @param capacity - The most meshes it keeps
     * @param budget - The most numbers its meshes hold together
     */
    constructor(capacity = 256, budget = 16_000_000) {
        this.capacity = capacity;
        this.budget = budget;
    }

    /** How many meshes it keeps. */
    get size(): number {
        return this.entries.size;
    }

    /** How many numbers its meshes hold together. */
    get weight(): number {
        return this.numbers;
    }

    /**
     * The mesh kept under `key`, which is now the most recently used.
     * @param key - The key, as `designMeshCacheKeyOf` makes it
     * @returns The mesh, or undefined when it is not kept
     */
    get(key: string): T | undefined {
        const found = this.entries.get(key);
        if (found === undefined) {
            return undefined;
        }
        this.entries.delete(key);
        this.entries.set(key, found);
        return found.mesh;
    }

    /**
     * Keeps `mesh` under `key` as the most recently used, then forgets the least recently used until
     * the cache is within its capacity and its budget. A mesh heavier than the whole budget is not kept.
     * @param key - The key, as `designMeshCacheKeyOf` makes it
     * @param mesh - The mesh
     */
    set(key: string, mesh: T): void {
        const previous = this.entries.get(key);
        if (previous !== undefined) {
            this.entries.delete(key);
            this.numbers -= previous.numbers;
        }
        const numbers = meshNumbersOf(mesh);
        if (numbers > this.budget) {
            return;
        }
        this.entries.set(key, { mesh, numbers });
        this.numbers += numbers;
        for (const [oldest, entry] of this.entries) {
            if (this.entries.size <= this.capacity && this.numbers <= this.budget) {
                break;
            }
            this.entries.delete(oldest);
            this.numbers -= entry.numbers;
        }
    }

    /** Forgets every mesh. */
    clear(): void {
        this.entries.clear();
        this.numbers = 0;
    }
}

/**
 * What decides how one placed part of a design build looks on its own: its appearance and the shape it
 * draws. Under the same drawing options, a redraw keeps what it drew for a part whose key is the same.
 * @param part - The part
 * @returns A string that changes whenever the part's own look does
 */
export function designPartKeyOf(part: DesignDrawnPart): string {
    return JSON.stringify([part.appearance ?? null, designMeshKeyOf(part)]);
}

/**
 * What decides how every part of a design build looks: the drawing options. A redraw under other
 * options draws every part again.
 * @param options - The resolved drawing options
 * @returns A string that changes whenever the options that decide the look do
 */
export function designOptionsKeyOf(options: DesignLookOptions): string {
    return JSON.stringify({
        drawFaces: options.drawFaces,
        drawEdges: options.drawEdges,
        edgeColour: options.edgeColour,
        edgeContrast: options.edgeContrast ?? null,
        wireColour: options.wireColour ?? null,
        edgeWidth: options.edgeWidth,
        edgeOpacity: options.edgeOpacity,
        faceColour: options.faceColour,
        faceOpacity: options.faceOpacity,
        analysisMin: options.analysisMin ?? null,
        analysisMax: options.analysisMax ?? null,
        isoCurvesColour: options.drawIsoCurves ? options.isoCurvesColour ?? null : null,
        shownIn: options.shownIn ?? null,
    });
}

/**
 * What decides how the placed parts of a design build look: their appearances, the shapes they
 * draw and the drawing options. A redraw with the same signature and the same placements only moves
 * what is drawn.
 * @param parts - The appearance and shape of each part, by part id
 * @param placed - The ids of the placed parts, in drawing order
 * @param options - The resolved drawing options
 * @returns A string that changes whenever the look does
 */
export function designSignatureOf(parts: ReadonlyMap<string, DesignDrawnPart>, placed: readonly string[], options: DesignLookOptions): string {
    return JSON.stringify({
        looks: placed.map(id => [id, designPartKeyOf(parts.get(id) ?? {})]),
        options: designOptionsKeyOf(options),
    });
}

/**
 * Whether two sets of placements place the same parts at the same component paths, in the same
 * order, whatever their matrices: a redraw between them only moves what is drawn.
 * @param first - One set of placements
 * @param second - The other set of placements
 * @returns True when only the matrices may differ
 */
export function samePlacements(first: ReadonlyMap<string, readonly PartPlacement[]>, second: ReadonlyMap<string, readonly PartPlacement[]>): boolean {
    if (first.size !== second.size) {
        return false;
    }
    for (const [part, list] of first) {
        const other = second.get(part);
        if (!other || other.length !== list.length) {
            return false;
        }
        for (let i = 0; i < list.length; i++) {
            if (list[i]!.path !== other[i]!.path) {
                return false;
            }
        }
    }
    return true;
}

/**
 * The drawing options that change the mesh the worker makes of a kernel shape: how finely its faces
 * are cut into triangles, and what else the mesh carries: the values of a surface analysis and the
 * iso curves of each face.
 */
export interface DesignMeshingOptions {
    precision: number;
    angularDeflection: number;
    relativeDeflection: boolean;
    allowQualityDecrease: boolean;
    forceFaceDeflection: boolean;
    precisionShare?: number | undefined;
    /** When false, no surface analysis is made, whatever `surfaceAnalysis` asks. */
    drawFaces?: boolean | undefined;
    /** The surface analysis whose values the faces carry; `none` or left out, they carry none. */
    surfaceAnalysis?: string | undefined;
    /** The pull direction of a `draftAngle` analysis, read only for it. */
    draftDirection?: readonly number[] | undefined;
    /** Whether the mesh carries the iso curves of each face. */
    drawIsoCurves?: boolean | undefined;
    /** How many iso curves of constant u each face gets, read only when they are drawn. */
    isoCurvesU?: number | undefined;
    /** How many iso curves of constant v each face gets, read only when they are drawn. */
    isoCurvesV?: number | undefined;
}

const NO_SURFACE_ANALYSIS = "none";
const DRAFT_ANGLE_ANALYSIS = "draftAngle";

function analysisMeshingOf(options: DesignMeshingOptions): unknown[] {
    const analysis = options.surfaceAnalysis;
    if (options.drawFaces === false || analysis === undefined || analysis === NO_SURFACE_ANALYSIS) {
        return [];
    }
    return [{ analysis, ...(analysis === DRAFT_ANGLE_ANALYSIS ? { draftDirection: options.draftDirection ?? null } : {}) }];
}

function isoMeshingOf(options: DesignMeshingOptions): unknown[] {
    return options.drawIsoCurves ? [{ isoCurves: [options.isoCurvesU ?? null, options.isoCurvesV ?? null] }] : [];
}

/**
 * The drawing options that change a part's mesh, written out as text: what a drawer keeps the meshes
 * of design parts under, and what tells a redraw whether its parts must be meshed again. Colours,
 * opacities and the other look options are left out, so changing them never meshes a part again,
 * while asking for a surface analysis or for iso curves does.
 * @param options - The resolved drawing options
 * @returns The text, the same for every set of options that meshes a shape the same way
 */
export function designMeshingTextOf(options: DesignMeshingOptions): string {
    return JSON.stringify([options.precision, options.angularDeflection, options.relativeDeflection, options.allowQualityDecrease, options.forceFaceDeflection, options.precisionShare ?? 0, ...analysisMeshingOf(options), ...isoMeshingOf(options)]);
}

/** The drawing options a design build's plan reads: the look, and the precision and the meshing options its parts are meshed with. */
export interface DesignPlanOptions extends DesignLookOptions {
    precision: number;
    /** The options the parts are meshed with, as `designMeshingTextOf` writes them; a build meshed with other text is meshed again rather than only moved. */
    meshing?: string | undefined;
}

/** What a drawer remembers of the design build it drew last on a node: what the next plan compares against. */
export interface DesignDrawMemory<T extends DesignMesh> {
    precision: number;
    /** The options the parts were meshed with, as `designMeshingTextOf` writes them. */
    meshing?: string | undefined;
    signature: string;
    placements: ReadonlyMap<string, readonly PartPlacement[]>;
    meshes: ReadonlyMap<string, T>;
}

/** A design build laid out for drawing: where each part stands, the placed parts in drawing order, what decides their look and the key of each one's mesh. */
export interface DesignDrawPlan<P extends DesignDrawnPart> {
    placements: Map<string, PartPlacement[]>;
    parts: Map<string, P>;
    placed: string[];
    signature: string;
    meshKeys: Map<string, string>;
    /** True when the build looks as the one drawn last and places the same parts at the same paths, so only the placements move. */
    posesOnly: boolean;
}

function meshedAlike(memory: DesignDrawMemory<DesignMesh>, options: DesignPlanOptions): boolean {
    return memory.precision === options.precision && memory.meshing === options.meshing;
}

/**
 * Lays a design build out for drawing, and tells whether the drawing it replaces only needs its parts
 * moved.
 * @param build - The parts and the components that place them
 * @param options - The resolved drawing options
 * @param memory - What the drawer remembers of the build drawn last on the same node, if any
 * @returns The plan
 */
export function designDrawPlanOf<P extends DesignDrawnPart & { id: string }>(build: { parts: readonly P[]; components?: PlacementSource["components"] }, options: DesignPlanOptions, memory: DesignDrawMemory<DesignMesh> | undefined): DesignDrawPlan<P> {
    const placements = partPlacementsOf(build);
    const parts = new Map(build.parts.map(part => [part.id, part]));
    const placed = [...placements.keys()].filter(id => parts.has(id));
    const signature = designSignatureOf(parts, placed, options);
    const meshKeys = new Map(placed.map(id => [id, designMeshKeyOf(parts.get(id)!)]));
    const posesOnly = memory !== undefined && meshedAlike(memory, options) && memory.signature === signature && samePlacements(memory.placements, placements);
    return { placements, parts, placed, signature, meshKeys, posesOnly };
}

/**
 * The mesh of every placed part of a plan: the one the drawing it replaces kept under the same key
 * at the same precision and meshing, else the one the drawer's cache holds, else one `mesh` makes, in a single
 * call for every part still without one. What `mesh` makes is kept in the cache.
 * @param plan - The plan
 * @param options - The resolved drawing options
 * @param memory - What the drawer remembers of the build drawn last on the same node, if any
 * @param meshing - The options the parts are meshed with, written out as text
 * @param cache - The meshes the drawer keeps across every build it draws
 * @param mesh - Meshes the given parts, one mesh per part in their order
 * @returns The meshes, by part id
 */
export async function designMeshesOf<T extends DesignMesh, P extends DesignDrawnPart>(plan: DesignDrawPlan<P>, options: DesignPlanOptions, memory: DesignDrawMemory<T> | undefined, meshing: string, cache: DesignMeshCache<T>, mesh: (parts: P[]) => Promise<T[]>): Promise<Map<string, T>> {
    const meshes = new Map<string, T>();
    if (memory !== undefined && meshedAlike(memory, options)) {
        for (const id of plan.placed) {
            const kept = memory.meshes.get(plan.meshKeys.get(id)!);
            if (kept !== undefined) {
                meshes.set(id, kept);
            }
        }
    }
    const cacheKeys = new Map(plan.placed.map(id => [id, designMeshCacheKeyOf(plan.parts.get(id)!, meshing)]));
    for (const id of plan.placed) {
        const cacheKey = cacheKeys.get(id);
        const cached = meshes.has(id) || cacheKey === undefined ? undefined : cache.get(cacheKey);
        if (cached !== undefined) {
            meshes.set(id, cached);
        }
    }
    const missing = plan.placed.filter(id => !meshes.has(id));
    if (missing.length > 0) {
        const made = await mesh(missing.map(id => plan.parts.get(id)!));
        missing.forEach((id, index) => {
            const madeMesh = made[index]!;
            const cacheKey = cacheKeys.get(id);
            meshes.set(id, madeMesh);
            if (cacheKey !== undefined) {
                cache.set(cacheKey, madeMesh);
            }
        });
    }
    return meshes;
}

/**
 * The meshes of a plan's placed parts by their mesh keys, which is how a drawer remembers them for
 * the next build it draws on the same node.
 * @param plan - The plan
 * @param meshes - The meshes, by part id
 * @returns The meshes, by mesh key
 */
export function meshesByKeyOf<T extends DesignMesh, P extends DesignDrawnPart>(plan: DesignDrawPlan<P>, meshes: ReadonlyMap<string, T>): Map<string, T> {
    return new Map(plan.placed.flatMap(id => {
        const found = meshes.get(id);
        return found === undefined ? [] : [[plan.meshKeys.get(id)!, found] as const];
    }));
}

import type * as Inputs from "@bitbybit-dev/simulation/lib/api/inputs";
import type { Base } from "../../inputs";
import type { AssemblyStructureDef } from "../assembly/assembly-structure-def";
import type { DesignJointType, DesignUnits } from "./document";

/**
 * A problem in a design document, with the JSON pointer of the value it is about, such as
 * `/features/2/radius`.
 */
export interface DesignIssue {
    path: string;
    message: string;
}

/**
 * What became of one feature in a build: `ok`, `failed` with why, `suppressed` by its own condition
 * or, for a sketch, because only suppressed features read it, `skipped` because a body, profile or
 * face it uses failed or was suppressed first, `rebound` when a reference lost its
 * faces and, in a build with `rebind: "report"`, took the faces most like its hint, or `pending` when
 * its outcome must come from the caller, as a script's does (see `pending` on the result); an
 * assembly reports a component whose part waits for a script `pending` the same way, and a
 * sub-assembly joined by a connector it publishes from such a part. `ms` is the time it took and
 * `cached` says it was reused from an earlier build of the same inputs. `messages` says why a feature
 * failed or was skipped, and on an `ok` one notes what may be wrong, such as a cut that removed
 * nothing. A failed feature whose lost
 * references have hints lists, in `repairs`, the faces most like each; a rebound one lists the faces
 * each took.
 */
export interface DesignFeatureReport {
    id: string;
    type: string;
    status: "ok" | "failed" | "skipped" | "suppressed" | "rebound" | "pending";
    ms: number;
    cached: boolean;
    messages: string[];
    repairs?: DesignRepair[];
}

/**
 * The faces most like a lost reference's hint, by the reference's JSON pointer, with the score of
 * the least like of them: those a rebound feature took, or those a failed one could take. `clear` says
 * they stand clear enough of the others that a build with `rebind: "report"` takes them, as a rebound
 * feature's always do.
 */
export interface DesignRepair {
    path: string;
    faces: number[];
    score: number;
    clear: boolean;
}

/**
 * An image a look draws: its `url`, and its SHA-256 as lowercase hexadecimal when known, so a viewer
 * that already holds the same image under another url uses it again.
 * @beta
 */
export interface DesignBuiltImage {
    url: string;
    sha256?: string;
}

/**
 * An image a look draws, with how strongly: `strength` scales a normal map's bumps and how dark an
 * occlusion map shades, 1 when left out.
 * @beta
 */
export interface DesignBuiltWeightedImage extends DesignBuiltImage {
    strength?: number;
}

/**
 * The images a look draws, as glTF's metallic-roughness material reads them: `baseColor` in sRGB,
 * multiplied by the look's color; `normal`; `orm`, with occlusion, roughness and metalness in its
 * red, green and blue, the last two multiplied by the look's own; and `emissive` in sRGB, multiplied
 * by the look's emissive color. One copy of each image covers `size`, its width and height in model
 * units, turned `rotation` degrees counterclockwise and moved by `offset`, right and up in model
 * units.
 * @beta
 */
export interface DesignBuiltMaps {
    size: Base.Vector2;
    rotation?: number;
    offset?: Base.Vector2;
    baseColor?: DesignBuiltImage;
    normal?: DesignBuiltWeightedImage;
    orm?: DesignBuiltWeightedImage;
    emissive?: DesignBuiltImage;
}

/**
 * How a look's images are laid on its faces: the `mode`, as `mesh.mappedUvs` takes it, and the
 * `frame` its projections work in; left out, the ground: normal along Y and X along X. In the mode
 * `unwrap` the faces are laid flat together, images standing upright in the frame, cut along
 * `seams`, edges by index as `shapes.edge.getEdges` numbers them; left out, the edges to cut are
 * found.
 * @beta
 */
export interface DesignBuiltMapping {
    mode: `${Base.uvMappingEnum}`;
    frame?: Base.Frame;
    seams?: number[];
}

/**
 * How built faces look: the faces as `shapes.face.getFaces` numbers them, with the values that
 * apply to them. A value left out, `maps` and `mapping` included, is the part's, unless the entry
 * names a `material`: its look, already in the entry's values, then takes the place of the part's on
 * the faces, so what it leaves out takes the defaults.
 */
export interface DesignBuiltFaceAppearance {
    indexes: number[];
    /**
     * The id of the material the faces wear in place of the part's look.
     * @beta
     */
    material?: string;
    color?: string;
    metallic?: number;
    roughness?: number;
    opacity?: number;
    emissive?: string;
    emissiveStrength?: number;
    /**
     * The images the faces draw.
     * @beta
     */
    maps?: DesignBuiltMaps;
    /**
     * How the images are laid on the faces.
     * @beta
     */
    mapping?: DesignBuiltMapping;
}

/**
 * The texture coordinates of faces a subdivision cage with `uvs` made: `patch` gives them over the
 * faces' own surface parameters, each control point `[u, v, 0]`, on the faces `indexes` lists as
 * `shapes.face.getFaces` numbers them.
 * @beta
 */
export interface DesignBuiltUvPatch {
    indexes: number[];
    patch: Base.NurbsSurface;
}

/**
 * How a built part looks, with every expression evaluated and face and edge references resolved.
 * `edges` is there only when the part's appearance names edges. With `maps` the faces draw images,
 * laid on them as `mapping` says, `auto` when it is left out.
 */
export interface DesignBuiltAppearance {
    color?: string;
    metallic?: number;
    roughness?: number;
    opacity?: number;
    emissive?: string;
    emissiveStrength?: number;
    edgeColor?: string;
    /**
     * The images the faces draw.
     * @beta
     */
    maps?: DesignBuiltMaps;
    /**
     * How the images are laid on the faces.
     * @beta
     */
    mapping?: DesignBuiltMapping;
    faces: DesignBuiltFaceAppearance[];
    edges?: DesignBuiltEdgeAppearance[];
    /**
     * Images laid on faces like stickers.
     * @beta
     */
    decals?: DesignBuiltDecal[];
    /**
     * Where the faces a subdivision cage with texture coordinates made take theirs, when a look lays
     * images by `uv` mapping.
     * @beta
     */
    uvPatches?: DesignBuiltUvPatch[];
}

/**
 * A font a built text decal draws in: its `url`, and its SHA-256 as lowercase hexadecimal when known.
 * @beta
 */
export interface DesignBuiltFont {
    url: string;
    sha256?: string;
}

/**
 * The text a built decal draws, with every value its record leaves out filled in, as
 * `DesignDecalText` describes them; `font` is there only when the record names one.
 * @beta
 */
export interface DesignBuiltDecalText {
    text: string;
    font?: DesignBuiltFont;
    color: string;
    background: string;
    backgroundOpacity: number;
    align: `${Base.horizontalAlignEnum}`;
    lineSpacing: number;
    letterSpacing: number;
    padding: number;
    strokeWidth: number;
    resolution: number;
}

/**
 * An image laid on built faces like a sticker: the faces as `shapes.face.getFaces` numbers them, and
 * the `frame`, `size` and `rotation` `mesh.decalMesh` lays the image with on their triangles; the
 * frame's origin is the image's middle, its normal faces out of the face there and its direction is
 * the image's right. It has `image`, or `text` to draw into the image first, never both. `opacity`
 * fades it, 1 when left out.
 * @beta
 */
export interface DesignBuiltDecal {
    id: string;
    image?: DesignBuiltImage;
    text?: DesignBuiltDecalText;
    faces: number[];
    frame: Base.Frame;
    size: Base.Vector2;
    rotation?: number;
    opacity?: number;
}

/**
 * The colour of built edges: the edges as `shapes.edge.getEdges` numbers them, and their colour.
 */
export interface DesignBuiltEdgeAppearance {
    indexes: number[];
    color?: string;
}

/**
 * The material of a built part, with its density and properties evaluated.
 */
export interface DesignBuiltMaterial {
    id: string;
    name?: string;
    standard?: string;
    density?: number;
    properties: Record<string, string | number | boolean>;
}

/**
 * A part a design built: its `id`, `name` and the `body` it is, its shape and per face the names
 * references find it by, its evaluated properties, material and appearance, its `volume` in the
 * document's length unit cubed when the body is solid, and its `mass` in kilograms when it is solid
 * and its material has a density. `center` is the middle of that volume, in the part's own
 * coordinates. `shapeHash` is a digest of the features and values that made the
 * shape: the same in every build that makes the same shape and new when the shape changes, so a
 * viewer keeps a mesh exactly as long as the shape it shows.
 *
 * `itemKey` names the item the part is: 16 hexadecimal digits over its document's id, its part id
 * and `parameters`, the declared values it reads (through its features, material, appearance and
 * properties, and back through the parameters computed from others). A parameter the part never
 * reads, the configuration that set the values and the document's version are not in it, so a
 * revision keeps the key and identical parts share it. `buildKey` adds the document's version, for
 * caches and editors that must tell revisions apart.
 *
 * In an assembly build each item is one entry, from its `document`, and its `id` is the part's own
 * followed by its item key, such as `post-3f9a1c2e5b7d4e8f`: the same item has the same id in every
 * build, whatever order the components are in. When the build is given several versions of the
 * document, the first eight digits of the version follow, so two revisions placed together stay two
 * parts. Tools may show the first eight digits of the key.
 *
 * A part whose body is a sheet body carries `sheet`: its record, which with the shape makes a part
 * `occt.fabrication.sheetMetal` takes (`{ shape, record: sheet.record, roles: {}, frames: {} }`), its
 * thickness, how many bends it has and the gauge it was started with.
 */
export interface DesignBuiltPart<T> {
    id: string;
    itemKey: string;
    buildKey: string;
    name: string;
    body: string;
    shape: T;
    shapeHash: string;
    faceNames: string[][];
    properties: Record<string, string | number | boolean>;
    material?: DesignBuiltMaterial;
    appearance?: DesignBuiltAppearance;
    volume?: number;
    mass?: number;
    center?: Base.Point3;
    connectors: DesignBuiltConnector[];
    document?: string;
    parameters: Record<string, number | string>;
    sheet?: DesignBuiltSheet;
}

/**
 * What a built sheet part is as sheet metal: its `record` as `occt.fabrication.sheetMetal` writes it,
 * its `thickness`, how many `bends` it has, and the material its start feature named as its `gauge`.
 */
export interface DesignBuiltSheet {
    record: string;
    thickness: number;
    bends: number;
    gauge?: string;
}

/**
 * A connector of a built part: its `id` and the frame it resolved to, in the part's own coordinates.
 */
export interface DesignBuiltConnector {
    id: string;
    frame: Base.Frame;
}

/**
 * One placed occurrence in a built assembly: its `path` of component ids from the top (`frame/bolt`),
 * the `parent` path it sits under, the built `part` it places or `assembly` true for a
 * sub-assembly, its placement `matrix` relative to its parent and `world` from the top, both
 * column-major 4 x 4, and its evaluated properties. Its `path` is also its link in the build's
 * `mechanism`.
 */
export interface DesignBuiltComponent {
    path: string;
    name: string;
    parent?: string;
    part?: string;
    assembly?: boolean;
    matrix: Base.TransformMatrix;
    world: Base.TransformMatrix;
    properties: Record<string, string | number | boolean>;
}

/**
 * A joint as built: its `path` (the joint's id, below the sub-assembly it belongs to), its type,
 * the `component` path it moves and the one it is joined `to` (none for a frame), its `angle` and
 * `offset`, its limits, and the `frame` of its axis in world coordinates: the joint turns about the
 * frame's normal and slides along it. A planar joint adds `x` and `y`, a ball joint `turnX`, `turnY`
 * and `turnZ`. The values are those the joint stands at: a passive joint's are where closing the
 * loops left it, and the angle and offset of one that closes a loop are measured there.
 */
export interface DesignBuiltJoint {
    path: string;
    type: DesignJointType;
    component: string;
    to?: string;
    angle: number;
    offset: number;
    x?: number;
    y?: number;
    turnX?: number;
    turnY?: number;
    turnZ?: number;
    limits: DesignBuiltJointLimits;
    closesLoop?: true;
    passive?: true;
    frame: Base.Frame;
}

/**
 * How far a built joint may go: the least and the most of each value that is limited, and the most a
 * ball joint may turn altogether.
 * @beta
 */
export interface DesignBuiltJointLimits {
    angle?: [number, number];
    offset?: [number, number];
    x?: [number, number];
    y?: [number, number];
    swing?: number;
}

/**
 * A line of an assembly's bill of materials: the built `part`, how many times it is placed through
 * every level, and its name and evaluated properties, such as its part number.
 */
export interface DesignBomLine {
    part: string;
    name: string;
    quantity: number;
    properties: Record<string, string | number | boolean>;
}

/**
 * An outcome the caller made, or kept from an earlier build, for the feature whose `hash` it carries: the
 * `shape`, and either the `names` of its faces in `shapes.face.getFaces` order, as a build names them,
 * or the `roles` a script gave its faces by index. A build takes it instead of making the feature, on
 * a copy of `shape`, which the caller keeps and deletes. The outcome of a sheet feature also carries
 * its `sheet` record, as a built part's `sheet.record` holds it; one without it is made again, since
 * no sheet feature can follow a body without its record.
 */
export interface DesignSuppliedOutcome<T> {
    hash: string;
    shape: T;
    names?: string[][];
    roles?: Record<string, number[]>;
    sheet?: string;
}

/**
 * A feature a build could not make itself, waiting for the caller: the script feature's `id`, its JSON
 * pointer (under `/documents/<position>` for a document an assembly places), the asset that holds its
 * code, the `inputs` its script is given (shapes, face and edge indexes, numbers and the values written
 * as they are) and the `hash` its outcome must be supplied under. The shapes in `inputs` are copies of
 * the bodies, the caller's to delete with the rest of the build's answer.
 */
export interface DesignPendingScript<T> {
    id: string;
    path: string;
    script: string;
    hash: string;
    inputs: Record<string, T | number | number[] | unknown>;
}

/**
 * What `design.build` made: the parts, a report per feature (per component for an assembly) in
 * document order, the problems found after the features ran (a part whose body failed, a property
 * that could not be evaluated), the configuration used, the value of every parameter, and the
 * `structure` that `assembly.manager.buildAssemblyDocument` turns into a document for STEP and glTF:
 * each part once under the document, or an assembly's placements. An assembly adds its
 * `components`, its `joints` and its bill of materials, and when a joint can move, its `mechanism`:
 * every component as a link, with its mass where its part has one and hidden where it is a
 * sub-assembly, its joints with their limits, and the connectors it publishes, for
 * `simulation.mechanisms` to pose and to reach with. `units` and `up` are the built document's,
 * filled in where it leaves them out, for the exports and views that read them. `pending` lists the features whose outcomes the caller has still to make, such as scripts.
 */
export interface DesignBuildResult<T> {
    parts: DesignBuiltPart<T>[];
    report: DesignFeatureReport[];
    issues: DesignIssue[];
    configuration?: string;
    parameters: Record<string, number | string>;
    components?: DesignBuiltComponent[];
    joints?: DesignBuiltJoint[];
    /**
     * How the assembly moves, as the simulation takes it, when one of its joints can move.
     * @beta
     */
    mechanism?: Inputs.Simulation.Mechanism;
    bom?: DesignBomLine[];
    structure?: AssemblyStructureDef<T>;
    properties?: Record<string, string | number | boolean>;
    units: Required<DesignUnits>;
    up: "y" | "z";
    pending?: DesignPendingScript<T>[];
    sketches?: DesignBuiltSketch<T>[];
    /**
     * The control nets of the freeform face features, when the build is asked for them.
     * @beta
     */
    nets?: DesignBuiltNet[];
    /**
     * The cages of the features that make one, such as subd features, when the build is asked for them.
     * @beta
     */
    cages?: DesignBuiltCage[];
}

/**
 * A sketch a build drew, listed when the build is asked for its sketches: the sketch feature's `id`,
 * its outline as a face (`face` true), a compound of faces when its loops make several, or as a wire when it is open or its `face` is false, the `frame` it was
 * drawn in, and per edge of the outline, in `shapes.edge.getEdges` order, the command that drew it as
 * `"<sketch id>.<command id>"`, or null for a command without an id. A sketch with points of its own lists
 * them as `points`; they are no part of the shape.
 */
export interface DesignBuiltSketch<T> {
    id: string;
    shape: T;
    face: boolean;
    frame: Base.Frame;
    commands: (string | null)[];
    /**
     * The sketch's own points, where its constraints put them.
     * @beta
     */
    points?: DesignBuiltSketchPoint[];
}

/**
 * A point of a built sketch: the `id` the sketch gives it and where it lies in the part.
 * @beta
 */
export interface DesignBuiltSketchPoint {
    id: string;
    position: Base.Point3;
}

/**
 * The control net of a freeform face feature, listed when the build is asked for its nets: the
 * feature's `id`, the `surface` whose poles the feature's `moves` name, raised to the feature's
 * degree and refined to its counts before any move, `held`, row by row, true where the
 * continuity of a side holds that control point in place, and `reversed`, true when the face's
 * outer side is against the surface's normal. A feature the build refuses for its moves still
 * lists its net, so they can be corrected, and every build hands out nets of its own to change.
 * @beta
 */
export interface DesignBuiltNet {
    id: string;
    surface: Base.NurbsSurface;
    held: boolean[][];
    reversed: boolean;
}

/**
 * The cage of a feature that makes one, listed when the build is asked for its cages: the feature's
 * `id` and its `cage` as the build read it, or for a subdThicken feature as it thickened its source's,
 * every point, crease sharpness and symmetry value a number, with `pointIds` and `faceIds` filled in,
 * `p0` and `f0` onward where the document leaves them out. A feature refused once its cage is read
 * still lists it, and every build hands out cages of its own to change.
 * @beta
 */
export interface DesignBuiltCage {
    id: string;
    cage: Base.SubdCage;
}

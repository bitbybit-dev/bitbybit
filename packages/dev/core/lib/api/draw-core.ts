import { isFiniteNumber, isRecord } from "@bitbybit-dev/base";
import type * as Inputs from "./inputs";
import type * as Models from "./models";
import { isFrameShaped } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { ShapeWithAppearance } from "./draw-appearance";
import { MATRIX_SIZE, POSITION_SIZE } from "./draw-numbers.constants";
import { nearLabels } from "./draw-collisions";
import type { CollisionLabelStyle } from "./draw-collisions-types";
import { frameLines, isCollisionReport, isMechanismPose, linkMatrixOf, poseToDraw, reportToDraw } from "./draw-markers";
import type { FrameMarkerLines, FrameMarkerStyle } from "./draw-markers-types";
import type { DrawableSheetPart } from "./draw-sheet-types";
import { isDrawableSheetPart } from "./draw-sheet";
import { isLookDecals, isLookMapping, isLookMaps, isLookUvPatches } from "./draw-look-maps-checks";

/**
 * Base interface for draw options - engine-specific implementations extend this
 */
export interface DrawOptionsBase {
    updatable?: boolean | undefined;
    hidden?: boolean | undefined;
    opacity?: number | undefined;
    colours?: string | string[] | undefined;
    size?: number | undefined;
}

/** Which of the two draw entry points can resolve a kind. */
export type DrawPhase = "sync" | "async";

/**
 * One entry of the ordered table a draw call walks to decide what it was handed.
 *
 * `kind` is the name a renderer registers its handler under, and the name the order is pinned by.
 * `phase` says which entry point can resolve it: a kernel shape has to cross to a worker and back,
 * so it is reachable only from the asynchronous call.
 */
export interface DrawableKind {
    readonly kind: string;
    readonly phase: DrawPhase;
    matches(entity: unknown): boolean;
}

/**
 * Base class for Draw implementations across all game engines.
 * Contains entity detection methods and shared validation utilities.
 */
export class DrawCore {

    private cachedDrawableKinds: readonly DrawableKind[] | undefined;

    protected drawableKinds(): readonly DrawableKind[] {
        return this.cachedDrawableKinds ??= [
            { kind: "jscadMesh", phase: "async", matches: (e) => this.detectJscadMesh(e) },
            { kind: "occtShape", phase: "async", matches: (e) => this.detectOcctShape(e) },
            { kind: "occtShapes", phase: "async", matches: (e) => this.detectOcctShapes(e) },
            { kind: "occtShapeWithAppearance", phase: "async", matches: (e) => this.detectShapeWithAppearance(e) },
            { kind: "occtShapesWithAppearance", phase: "async", matches: (e) => this.detectShapesWithAppearance(e) },
            { kind: "occtMixedShapes", phase: "async", matches: (e) => this.detectMixedShapes(e) },
            { kind: "designBuild", phase: "async", matches: (e) => this.detectDesignBuild(e) },
            { kind: "occtDocument", phase: "async", matches: (e) => this.detectOcctDocument(e) },
            { kind: "documentAnnotations", phase: "async", matches: (e) => this.detectDocumentAnnotations(e) },
            { kind: "hatchedSection", phase: "async", matches: (e) => this.detectHatchedSection(e) },
            { kind: "jscadMeshes", phase: "async", matches: (e) => this.detectJscadMeshes(e) },
            { kind: "manifoldShape", phase: "async", matches: (e) => this.detectManifoldShape(e) },
            { kind: "manifoldShapes", phase: "async", matches: (e) => this.detectManifoldShapes(e) },
            { kind: "decomposedMeshes", phase: "async", matches: (e) => this.detectDecomposedMeshes(e) },
            { kind: "decomposedMesh", phase: "async", matches: (e) => this.detectDecomposedMesh(e) },
            { kind: "manifoldMesh", phase: "async", matches: (e) => this.detectManifoldMesh(e) },
            { kind: "manifoldMeshes", phase: "async", matches: (e) => this.detectManifoldMeshes(e) },
            { kind: "indexedMesh", phase: "async", matches: (e) => this.detectIndexedMesh(e) },
            { kind: "indexedMeshes", phase: "async", matches: (e) => this.detectIndexedMeshes(e) },
            { kind: "recipeMeshes", phase: "async", matches: (e) => this.detectRecipeMeshes(e) },
            { kind: "line", phase: "sync", matches: (e) => this.detectLine(e) },
            { kind: "point", phase: "sync", matches: (e) => this.detectPoint(e) },
            { kind: "jscadPath", phase: "sync", matches: (e) => this.detectJscadPath(e) },
            { kind: "polyline", phase: "sync", matches: (e) => this.detectPolyline(e) },
            { kind: "frame", phase: "sync", matches: (e) => this.detectFrame(e) },
            { kind: "mechanismPose", phase: "sync", matches: (e) => this.detectMechanismPose(e) },
            { kind: "collisionReport", phase: "sync", matches: (e) => this.detectCollisionReport(e) },
            { kind: "node", phase: "sync", matches: (e) => this.detectNode(e) },
            { kind: "verbCurve", phase: "sync", matches: (e) => this.detectVerbCurve(e) },
            { kind: "verbSurface", phase: "sync", matches: (e) => this.detectVerbSurface(e) },
            { kind: "jscadPaths", phase: "sync", matches: (e) => this.detectJscadPaths(e) },
            { kind: "polylines", phase: "sync", matches: (e) => this.detectPolylines(e) },
            { kind: "frames", phase: "sync", matches: (e) => this.detectFrames(e) },
            { kind: "lines", phase: "sync", matches: (e) => this.detectLines(e) },
            { kind: "points", phase: "sync", matches: (e) => this.detectPoints(e) },
            { kind: "nodes", phase: "sync", matches: (e) => this.detectNodes(e) },
            { kind: "verbCurves", phase: "sync", matches: (e) => this.detectVerbCurves(e) },
            { kind: "verbSurfaces", phase: "sync", matches: (e) => this.detectVerbSurfaces(e) },
            { kind: "tag", phase: "sync", matches: (e) => this.detectTag(e) },
            { kind: "tags", phase: "sync", matches: (e) => this.detectTags(e) },
        ];
    }

    /**
     * The first kind of the given phase that matches, among those a handler was registered for.
     *
     * The handler is looked up before the check runs, so a renderer that does not draw a kind never
     * asks about it - which is what the hand-written chains achieved by simply not having the branch.
     * @ignore true
     */
    protected resolveDrawableKind(entity: unknown, phase: DrawPhase, handled: (kind: string) => boolean): string | undefined {
        const found = this.drawableKinds().find((k) => k.phase === phase && handled(k.kind) && k.matches(entity));
        return found?.kind;
    }

    detectPoint(entity: unknown): entity is Inputs.Base.Point3 {
        return (Array.isArray(entity) && entity.length === POSITION_SIZE && this.checkIfElementsInArrayAreNumbers(entity));
    }

    detectPoints(entity: unknown): entity is Inputs.Base.Point3[] {
        return Array.isArray(entity) &&
            entity.length > 0 &&
            this.checkIfElementsInArrayAreArrays(entity) &&
            this.arraysInChildrenArraysContainNumbers(entity) &&
            this.arraysInChildrenArraysAreOfLength3(entity);
    }

    detectLine(entity: unknown): entity is Inputs.Base.Line3 | Inputs.Base.Segment3 {
        if (!entity || typeof entity !== "object") {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        return !!(obj["start"] && obj["end"] && Array.isArray(obj["start"]) && Array.isArray(obj["end"])) || 
               (Array.isArray(entity) && entity.length === 2 && 
                Array.isArray(entity[0]) && Array.isArray(entity[1]) && 
                this.checkIfElementsInArrayAreNumbers(entity[0]) && entity[0].length === POSITION_SIZE && 
                this.checkIfElementsInArrayAreNumbers(entity[1]) && entity[1].length === POSITION_SIZE);
    }

    detectLines(entity: unknown): entity is (Inputs.Base.Line3 | Inputs.Base.Segment3)[] {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectLine(el));
    }

    /**
     * Reads the ends of a line, whichever of its two forms it has: named start and end points, or the
     * two points of a segment.
     * @param line - The line or segment to read
     * @returns The start and the end point
     * @ignore true
     */
    protected endsOfLine(line: Inputs.Base.Line3 | Inputs.Base.Segment3): Inputs.Base.Point3[] {
        return "start" in line ? [line.start, line.end] : [...line];
    }

    /**
     * The three-dimensional points a JSCAD path draws as.
     *
     * A `Path2` is two-dimensional and its points are `[x, y]` pairs, so drawing one through a
     * polyline primitive - which is what every renderer here does - needs the third component
     * supplied rather than left off the end: a two-element point read as a three-element one takes
     * the next point's x as its own z and the whole line skews. A closed path also has to be closed
     * explicitly, because its final segment back to the start is implied by `isClosed` rather than
     * by a repeated point.
     *
     * The path's transforms are applied here rather than assumed already applied. JSCAD accumulates
     * a translate or a rotate into `transforms` and leaves `points` untouched until something asks
     * for them, so a moved path still carries the coordinates it was built at - and reading `points`
     * straight off draws it back at its original pose while the solid built from the same path draws
     * where it was moved to. The matrix is column-major and the path is flat, so only the four terms
     * that touch x and y are worth multiplying.
     */
    protected pathToPolylinePoints(path: Inputs.JSCAD.JSCADPath2): Inputs.Base.Point3[] {
        const points = path.points ?? [];
        const m = path.transforms;
        const transformed = Array.isArray(m) && m.length === MATRIX_SIZE;
        const drawn: Inputs.Base.Point3[] = points.map(p => transformed
            ? [m[0] * p[0] + m[4] * p[1] + m[12], m[1] * p[0] + m[5] * p[1] + m[13], 0]
            : [p[0], p[1], 0]);
        if (path.isClosed && drawn.length > 0) {
            drawn.push(drawn[0]!);
        }
        return drawn;
    }

    /**
     * Whether the entity is a JSCAD 2D path.
     *
     * It matters because a path also carries `points`, so without this check it is drawn as a
     * three-dimensional polyline built from two-dimensional points - which draws, and draws the
     * wrong thing.
     *
     * Both fields are load-bearing. `isClosed` is what tells a path from JSCAD's other two kinds,
     * and is the test the kernel's own narrowing uses - but it is not enough here, because this
     * repository's own polyline DTO carries `isClosed` too, and matching on it alone flattens every
     * closed polyline to z = 0. `transforms` is what every JSCAD entity carries and no polyline
     * does, so the pair identifies a path and nothing else.
     */
    detectJscadPath(entity: unknown): entity is Inputs.JSCAD.JSCADPath2 {
        if (!entity || typeof entity !== "object" || Array.isArray(entity)) {
            return false;
        }
        return "isClosed" in entity
            && "transforms" in entity
            && Array.isArray((entity as Record<string, unknown>)["points"]);
    }

    detectJscadPaths(entity: unknown): entity is Inputs.JSCAD.JSCADPath2[] {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectJscadPath(el));
    }

    /**
     * Whether the entity is a polyline: an object carrying a `points` array.
     *
     * A JSCAD `Path2` also carries `points`, so it is excluded here rather than left to the dispatch
     * order to catch - a path has its own handler, and a check that decides what something is should
     * not depend on what was asked first.
     *
     * Still not a type predicate: `points` is a shape many objects have, so asserting
     * `Base.Polyline3` would be a claim this check cannot support, and a predicate that is wrong is
     * worse than a boolean that is wrong, because the compiler believes it.
     */
    detectPolyline(entity: unknown): boolean {
        if (!entity || typeof entity !== "object") {
            return false;
        }
        if (this.detectJscadPath(entity)) {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        return obj["points"] !== undefined && Array.isArray(obj["points"]);
    }

    detectPolylines(entity: unknown): boolean {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectPolyline(el));
    }

    /**
     * Whether the entity is a frame: an object with an `origin`, a `normal` and a `direction`,
     * three finite numbers each.
     */
    detectFrame(entity: unknown): entity is Inputs.Base.Frame {
        return isFrameShaped(entity);
    }

    detectFrames(entity: unknown): entity is Inputs.Base.Frame[] {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectFrame(el));
    }

    /**
     * The lines a list of frames is drawn with, gathered into one list so that the whole list
     * draws as one object, whatever its length.
     *
     * Each frame gives its X, Y and Z axes from its origin, `size` long, and, with `drawPlane`, a
     * square grid in its plane centered on the origin, as wide as an axis is long and so reaching
     * half as far, four cells a side. The grid's two middle lines stop at the origin, where the X
     * and Y axes carry on, so no two lines overlap. A frame whose axes cannot be squared draws
     * nothing, and a list of only such frames gives no lines at all.
     */
    protected frameMarkerLines(frames: readonly Inputs.Base.Frame[], style: FrameMarkerStyle): FrameMarkerLines {
        return frameLines(frames, style);
    }

    /**
     * Whether the entity is a mechanism's pose, as `simulation.mechanisms.pose` returns it.
     */
    detectMechanismPose(entity: unknown): entity is Inputs.Simulation.MechanismPose {
        return isMechanismPose(entity);
    }

    /**
     * The mechanism's pose an entity is, or one with nothing to draw for an entity that is none.
     */
    protected mechanismPoseOf(entity: unknown): Inputs.Simulation.MechanismPose {
        return poseToDraw(entity);
    }

    /**
     * Whether the entity is what a collision check found, as `simulation.collisions.check` returns it.
     */
    detectCollisionReport(entity: unknown): entity is Inputs.Simulation.CollisionReport {
        return isCollisionReport(entity);
    }

    /**
     * What a collision check found, or a report of nothing for an entity that is none.
     */
    protected collisionReportOf(entity: unknown): Inputs.Simulation.CollisionReport {
        return reportToDraw(entity);
    }

    /**
     * The labels that stand beside a drawn collision report, one for each pair of bodies, and none for
     * any other entity.
     */
    protected collisionLabelsOf(entity: unknown, styleNow: () => CollisionLabelStyle): Inputs.Tag.TagDto[] {
        return isCollisionReport(entity) ? nearLabels(entity, styleNow()) : [];
    }

    /**
     * The matrix that takes the link an object is fastened to from where it is modelled to where it
     * stands in the pose.
     *
     * @throws InputError when it is given no object or no pose, or the pose has no such link, naming
     * the ones it has
     */
    protected linkMatrix(inputs: Inputs.Simulation.MoveWithLinkDto<unknown>): Inputs.Base.TransformMatrix {
        return linkMatrixOf(inputs);
    }

    /**
     * Whether the entity looks like a scene node.
     *
     * Deliberately not a type predicate: the check is that `id` is a string containing "node", which
     * any object can satisfy, so it cannot honestly assert a renderer's node type. Nodes are also a
     * single renderer's concept, which is why the honest version of this check belongs beside that
     * renderer rather than here.
     */
    detectNode(entity: unknown): boolean {
        if (!entity || typeof entity !== "object" || Array.isArray(entity)) {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        return typeof obj["id"] === "string" && obj["id"].includes("node");
    }

    detectNodes(entity: unknown): boolean {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectNode(el));
    }

    /**
     * Whether the entity is a Verb NURBS curve, by the degree and knots on its `_data`.
     *
     * Deliberately not a type predicate: `Base.VerbCurve` and `Base.VerbSurface` are both the
     * structural `{ tessellate }`, so `entity is Base.VerbCurve` would be true of a surface as well
     * and would narrow nothing. That identity is intentional - it is what keeps drawing independent
     * of the verb library - and `bitbybit.verb` is deprecated, so this stays a boolean rather than
     * growing types for an area that comes out in the next major.
     */
    detectVerbCurve(entity: unknown): boolean {
        if (!entity || typeof entity !== "object" || Array.isArray(entity)) {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        const data = obj["_data"] as Record<string, unknown> | undefined;
        return data !== undefined && data["controlPoints"] !== undefined && data["knots"] !== undefined && data["degree"] !== undefined;
    }

    /**
     * Whether the entity is a Verb NURBS surface, by the U and V degrees and knots on its `_data`.
     *
     * Deliberately not a type predicate, for the reason given on the curve check above.
     */
    detectVerbSurface(entity: unknown): boolean {
        if (!entity || typeof entity !== "object" || Array.isArray(entity)) {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        const data = obj["_data"] as Record<string, unknown> | undefined;
        return data !== undefined && data["controlPoints"] !== undefined && 
               data["degreeU"] !== undefined && data["degreeV"] !== undefined && 
               data["knotsU"] !== undefined && data["knotsV"] !== undefined;
    }

    detectVerbCurves(entity: unknown): boolean {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectVerbCurve(el));
    }

    detectVerbSurfaces(entity: unknown): boolean {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectVerbSurface(el));
    }

    detectJscadMesh(entity: unknown): entity is Inputs.JSCAD.JSCADGeom2 | Inputs.JSCAD.JSCADGeom3 {
        if (!entity || typeof entity !== "object" || Array.isArray(entity)) {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        return obj["sides"] !== undefined || obj["polygons"] !== undefined;
    }

    detectJscadMeshes(entity: unknown): entity is (Inputs.JSCAD.JSCADGeom2 | Inputs.JSCAD.JSCADGeom3)[] {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectJscadMesh(el));
    }

    detectOcctShape(entity: unknown): entity is Inputs.OCCT.TopoDSShapePointer {
        if (!entity || typeof entity !== "object") {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        return obj["type"] === "occ-shape";
    }

    detectOcctShapes(entity: unknown): entity is Inputs.OCCT.TopoDSShapePointer[] {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectOcctShape(el));
    }

    detectManifoldShape(entity: unknown): entity is Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer {
        if (!entity || typeof entity !== "object") {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        return obj["type"] === "manifold-shape";
    }

    detectManifoldShapes(entity: unknown): entity is (Inputs.Manifold.ManifoldPointer | Inputs.Manifold.CrossSectionPointer)[] {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectManifoldShape(el));
    }

    /**
     * Whether the entity is a kernel shape with an appearance to draw it in: a `shape` the OCCT
     * kernel returned and, when given, an `appearance` whose `faces` and `edges` entries each list
     * integer indexes, with colors given as strings, images and their mapping as `isLookMaps`
     * and `isLookMapping` ask, decals as `isLookDecals` asks and texture coordinate patches as
     * `isLookUvPatches` asks. A shape with roles, such as a sheet metal part or
     * a gear with its faces named, carries no appearance and is one too, so it draws as its `shape`.
     */
    detectShapeWithAppearance(entity: unknown): entity is ShapeWithAppearance {
        if (!isRecord(entity)) {
            return false;
        }
        return this.detectOcctShape(entity["shape"]) && (entity["appearance"] === undefined || isAppearance(entity["appearance"]));
    }

    /**
     * Whether the entity is a sheet metal part, as an `occt.fabrication.sheetMetal` operation returns it: a
     * shape with its appearance, as `detectShapeWithAppearance` asks, that carries its `roles` and
     * the `record` its looks and bend lines are read from.
     * @beta
     */
    detectSheetPart(entity: unknown): entity is DrawableSheetPart {
        return this.detectShapeWithAppearance(entity) && isDrawableSheetPart(entity);
    }

    /**
     * Whether the entity is a list that holds both kernel shapes and shapes with their appearance,
     * such as sheet metal parts beside plain shapes, and nothing else; drawn, each becomes a shape
     * with its appearance, a plain shape one without.
     * @beta
     */
    detectMixedShapes(entity: unknown): entity is (Inputs.OCCT.TopoDSShapePointer | ShapeWithAppearance)[] {
        return Array.isArray(entity)
            && entity.every(el => this.detectOcctShape(el) || this.detectShapeWithAppearance(el))
            && entity.some(el => this.detectOcctShape(el))
            && entity.some(el => this.detectShapeWithAppearance(el));
    }

    detectShapesWithAppearance(entity: unknown): entity is ShapeWithAppearance[] {
        return Array.isArray(entity) && entity.length > 0 && entity.every(el => this.detectShapeWithAppearance(el));
    }

    /**
     * Whether the entity is what `occt.design.build` or `occt.design.section` returns: a `report`
     * list, or the section's `frame`, and `parts` that each carry an `id` and a kernel `shape` with an
     * optional appearance, and, for an assembly, `components` that each carry a `path`, an optional
     * `part` and a 4 x 4 `world` matrix.
     */
    detectDesignBuild(entity: unknown): entity is Models.OCCT.DesignBuildResult<Inputs.OCCT.TopoDSShapePointer> | Models.OCCT.DesignSection<Inputs.OCCT.TopoDSShapePointer> {
        if (!isRecord(entity) || !(Array.isArray(entity["report"]) || isRecord(entity["frame"])) || !Array.isArray(entity["parts"])) {
            return false;
        }
        const partsDrawable = entity["parts"].every(part => isRecord(part) && typeof part["id"] === "string" && this.detectShapeWithAppearance(part));
        const components = entity["components"];
        return partsDrawable && (components === undefined || (Array.isArray(components) && components.every(isPlacedComponent)));
    }

    /**
     * Whether the entity is an assembly document the OCCT kernel holds, as
     * `assembly.manager.loadStepToDoc` returns it: the reference the worker gives a document, which
     * no other kernel object carries.
     * @beta
     */
    detectOcctDocument(entity: unknown): entity is Inputs.OCCT.TDocStdDocumentPointer {
        return isRecord(entity) && entity["type"] === "occ-document" && (typeof entity["hash"] === "number" || typeof entity["hash"] === "string");
    }

    /**
     * Whether the entity is what `assembly.query.getDocumentAnnotations` returns: `annotations` that
     * each carry their `lines` and `fills` as lists, and a list of saved `views`.
     * @beta
     */
    detectDocumentAnnotations(entity: unknown): entity is Models.OCCT.DocumentAnnotations {
        return isRecord(entity) && Array.isArray(entity["views"]) && Array.isArray(entity["annotations"])
            && entity["annotations"].every(annotation => isRecord(annotation) && Array.isArray(annotation["lines"]) && Array.isArray(annotation["fills"]));
    }

    /**
     * Whether the entity is what `operations.hatchedSectionByFrame` returns: a `frame`, and a list of
     * `shapes` that each carry their `angle` and `caps`, every cap with its `hatch` boundaries.
     * @beta
     */
    detectHatchedSection(entity: unknown): entity is Models.OCCT.HatchedSection<Inputs.OCCT.TopoDSShapePointer> {
        return isRecord(entity) && isFrameShaped(entity["frame"]) && Array.isArray(entity["shapes"])
            && entity["shapes"].every(cut => isRecord(cut) && typeof cut["angle"] === "number" && Array.isArray(cut["caps"])
                && cut["caps"].every(cap => isRecord(cap) && isRecord(cap["hatch"]) && Array.isArray(cap["hatch"]["boundaries"])));
    }

    detectDecomposedMesh(entity: unknown): entity is Inputs.OCCT.DecomposedMeshDto {
        if (!entity || typeof entity !== "object" || Array.isArray(entity)) {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        if (obj["type"] === "occ-shape" || obj["type"] === "manifold-shape") {
            return false;
        }
        return Array.isArray(obj["faceList"]) || Array.isArray(obj["edgeList"]) || Array.isArray(obj["pointsList"]);
    }

    detectDecomposedMeshes(entity: unknown): entity is Inputs.OCCT.DecomposedMeshDto[] {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectDecomposedMesh(el));
    }

    detectManifoldMesh(entity: unknown): entity is Inputs.Manifold.DecomposedManifoldMeshDto {
        return isRecord(entity) && typeof entity["numProp"] === "number" && entity["vertProperties"] instanceof Float32Array && entity["triVerts"] instanceof Uint32Array;
    }

    detectManifoldMeshes(entity: unknown): entity is Inputs.Manifold.DecomposedManifoldMeshDto[] {
        return Array.isArray(entity) && entity.length > 0 && entity.every(el => this.detectManifoldMesh(el));
    }

    /**
     * Whether the entity is an indexed mesh, as `mesh.toIndexed` and `nurbs.surface.toMesh` give
     * one: an object whose `positions` and `indices` are lists. Whether the numbers in them can be
     * drawn is checked when the mesh is drawn, which refuses one that cannot.
     * @param entity - The value to check
     * @returns True when it has the shape of an indexed mesh
     * @beta
     */
    detectIndexedMesh(entity: unknown): entity is Inputs.Base.IndexedMesh {
        return isRecord(entity) && Array.isArray(entity["positions"]) && Array.isArray(entity["indices"]);
    }

    /**
     * Whether the entity is a list of indexed meshes and nothing else, each as `detectIndexedMesh`
     * asks.
     * @param entity - The value to check
     * @returns True for a list that holds at least one indexed mesh and only indexed meshes
     * @beta
     */
    detectIndexedMeshes(entity: unknown): entity is Inputs.Base.IndexedMesh[] {
        return Array.isArray(entity) && entity.length > 0 && entity.every(el => this.detectIndexedMesh(el));
    }

    /**
     * Whether the entity is what `manifold.recipes.meshes` gives: meshes, and placements that each
     * name one of them or -1, place it by sixteen finite numbers and carry a tag.
     */
    detectRecipeMeshes(entity: unknown): entity is Inputs.Manifold.RecipeMeshesDto {
        if (!isRecord(entity) || !Array.isArray(entity["meshes"]) || !Array.isArray(entity["placements"])) {
            return false;
        }
        const meshes = entity["meshes"];
        return meshes.every((mesh) => this.detectManifoldMesh(mesh))
            && entity["placements"].every((placement) => isRecipePlacement(placement, meshes.length));
    }

    detectTag(entity: unknown): entity is Inputs.Tag.TagDto {
        if (!entity || typeof entity !== "object" || Array.isArray(entity)) {
            return false;
        }
        const obj = entity as Record<string, unknown>;
        return obj["text"] !== undefined;
    }

    detectTags(entity: unknown): entity is Inputs.Tag.TagDto[] {
        return Array.isArray(entity) && entity.length > 0 && !entity.some(el => !this.detectTag(el));
    }

    checkIfElementsInArrayAreNumbers(array: unknown[]): boolean {
        return !array.some(el => typeof el !== "number" || isNaN(el));
    }

    checkIfElementsInArrayAreArrays(array: unknown[]): boolean {
        return !array.some(el => !Array.isArray(el));
    }

    arraysInChildrenArraysContainNumbers(array: unknown[][]): boolean {
        return !array.some(el => !this.checkIfElementsInArrayAreNumbers(el));
    }

    arraysInChildrenArraysAreOfLength3(array: unknown[][]): boolean {
        return !array.some(el => el.length !== POSITION_SIZE);
    }

    /**
     * Validate if draw input contains valid entity data
     * @param entity - Entity to validate
     * @returns True if valid, false otherwise
     */
    protected isValidDrawInput(entity: unknown): boolean {
        if (entity === null || entity === undefined) {
            return false;
        }
        
        if (Array.isArray(entity) && entity.length === 0) {
            return false;
        }
        
        return true;
    }

    /**
     * Type guard for Tag DTO
     * @param value - Value to check
     * @returns True if value has text property (TagDto)
     */
    protected isTagDto(value: unknown): value is Inputs.Tag.TagDto {
        return value !== null && 
               value !== undefined && 
               typeof value === "object" && 
               "text" in (value);
    }

    /**
     * Type guard for Tag DTO array
     * @param value - Value to check
     * @returns True if value is array of TagDtos
     */
    protected isTagDtoArray(value: unknown): value is Inputs.Tag.TagDto[] {
        return Array.isArray(value) && 
               value.length > 0 && 
               this.isTagDto(value[0]);
    }
}

function isLookValues(value: Record<string, unknown>): boolean {
    return ["color", "emissive"].every(key => value[key] === undefined || typeof value[key] === "string")
        && ["metallic", "roughness", "opacity", "emissiveStrength"].every(key => value[key] === undefined || isFiniteNumber(value[key]))
        && (value["maps"] === undefined || isLookMaps(value["maps"]))
        && (value["mapping"] === undefined || isLookMapping(value["mapping"]));
}

function isIndexList(value: unknown): boolean {
    return Array.isArray(value) && value.every(index => Number.isInteger(index));
}

function isEntryList(value: unknown, isEntry: (entry: Record<string, unknown>) => boolean): boolean {
    return value === undefined || (Array.isArray(value) && value.every(entry => isRecord(entry) && isIndexList(entry["indexes"]) && isEntry(entry)));
}

/**
 * The shapes of a list as shapes with their appearance: each kernel shape reference as a shape
 * without one, each shape with its appearance as it is.
 * @param entities - The kernel shapes and the shapes with their appearance, in any order
 * @returns A new list, in the same order
 * @beta
 */
export function asShapesWithAppearance(entities: readonly (Inputs.OCCT.TopoDSShapePointer | ShapeWithAppearance)[]): ShapeWithAppearance[] {
    return entities.map(entity => "shape" in entity ? entity : { shape: entity });
}

/**
 * The shapes of a list drawn with sheet options, each sheet metal part replaced by what
 * `occt.fabrication.sheetMetal.colorByKind` handed back for it, checked to be a shape with its appearance.
 * @param entities - The shapes, sheet metal parts among them
 * @param looked - What the worker handed back for each, in the same order; read only for the sheet metal parts
 * @returns A new list, in the same order
 * @throws Error when what came back for a sheet metal part is not a shape with its appearance
 * @beta
 */
export function lookedShapesOf(entities: readonly ShapeWithAppearance[], looked: readonly unknown[]): ShapeWithAppearance[] {
    return entities.map((entity, at) => {
        if (!isDrawableSheetPart(entity)) {
            return entity;
        }
        const answer = looked[at];
        if (!isShapeWithAppearance(answer)) {
            throw new Error("Coloring a sheet metal part by kind did not return a shape with its appearance.");
        }
        return answer;
    });
}

/**
 * Whether a value is a kernel shape with an appearance to draw it in, as
 * `DrawCore.detectShapeWithAppearance` asks of what a caller hands over, for a value a worker hands
 * back: a `shape` reference the OCCT kernel returned and an `appearance` whose `faces` and `edges`
 * entries list integer indexes, with colors given as strings.
 * @param value - The value to check
 * @returns True when it can be drawn with its appearance
 * @beta
 */
export function isShapeWithAppearance(value: unknown): value is ShapeWithAppearance {
    return isRecord(value) && isRecord(value["shape"]) && value["shape"]["type"] === "occ-shape" && isAppearance(value["appearance"]);
}

function isAppearance(value: unknown): boolean {
    return isRecord(value) && isLookValues(value)
        && (value["edgeColor"] === undefined || typeof value["edgeColor"] === "string")
        && isEntryList(value["faces"], isLookValues)
        && isEntryList(value["edges"], entry => entry["color"] === undefined || typeof entry["color"] === "string")
        && (value["decals"] === undefined || isLookDecals(value["decals"]))
        && (value["uvPatches"] === undefined || isLookUvPatches(value["uvPatches"]));
}


function isRecipePlacement(value: unknown, meshCount: number): boolean {
    return isRecord(value) && Number.isInteger(value["mesh"]) && (value["mesh"] as number) >= -1 && (value["mesh"] as number) < meshCount
        && Array.isArray(value["matrix"]) && value["matrix"].length === MATRIX_SIZE && value["matrix"].every(isFiniteNumber)
        && isRecord(value["tag"]) && (value["group"] === undefined || Number.isInteger(value["group"]));
}

function isPlacedComponent(value: unknown): boolean {
    return isRecord(value) && typeof value["path"] === "string"
        && (value["part"] === undefined || typeof value["part"] === "string")
        && Array.isArray(value["world"]) && value["world"].length === MATRIX_SIZE && value["world"].every(isFiniteNumber);
}

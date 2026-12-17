import type { OccHelper } from "../../occ-helper";
import type { BitbybitOcctModule, TopoDS_Shape, TopoDS_Shell, TopoDS_Solid } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import type { Base } from "../../api/inputs";
import type * as Models from "../../api/models";
import { InputError, resolveDto } from "@bitbybit-dev/base";
import { checkedWithin } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import type * as Resolved from "../../api/resolved-inputs";
import { scale3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { released } from "../base/release";
import { closesOnItself, shellOfCheckedPatches } from "../base/nurbs-nets";

/**
 * Solids in OpenCascade: closed shapes that enclose a volume. Build one from a primitive
 * (`createBox`, `createSphere`, `createCylinder`, `createCone`, `createTorus`), from a flat profile
 * extruded front and back (the star, n-gon, heart, beam and other profile solids), or from a closed
 * shell with `fromClosedShell`; then measure it with the volume, surface area and center of mass
 * getters, and filter points by whether they lie inside it. Vertices, edges, wires, faces, shells
 * and compounds have their own classes beside this one under `shapes`.
 */
export class OCCTSolid {

    constructor(
        private readonly occ: BitbybitOcctModule,
        private readonly och: OccHelper
    ) {
    }

    /**
     * Collects diagnostic facts about a solid: how many faces and edges it has, its surface area and
     * volume, and for every face the surface type, degrees, control point counts, bounds and area.
     *
     * `valid` is false only for an empty or null shape, which gives zero counts; it does not check
     * the geometry, which `shapeFix.isValid` does.
     * @param inputs - The solid to inspect
     * @returns The report with counts, area, volume and one entry per face
     * @group debug
     * @shortname solid debug info
     * @drawable false
     * @example
     * ```typescript
     * const info = await bitbybit.occt.shapes.solid.debugInfo({ shape: box });
     * console.log(info.nbFaces, info.volume);
     * ```
     */
    debugInfo(inputs: Inputs.OCCT.ShapeDto<TopoDS_Solid>): Models.OCCT.SolidDebugInfo {
        if (!inputs.shape || inputs.shape.IsNull()) {
            return { valid: false, nbFaces: 0, nbEdges: 0, area: 0, volume: 0, faces: [] };
        }
        const faces = this.och.shapeGettersService.getFaces({ shape: inputs.shape });
        const faceInfos = released(faces, () => faces.map((f) => JSON.parse(this.occ.FaceDebugInfoJson(f)) as Models.OCCT.FaceDebugInfo));
        const nbEdges = this.occ.CountSubShapes(inputs.shape, this.occ.TopAbs_ShapeEnum.EDGE, true);
        const area = faceInfos.reduce((sum, f) => sum + (f.area ?? 0), 0);
        const volume = this.och.solidsService.getSolidVolume({ shape: inputs.shape });
        return { valid: true, nbFaces: faces.length, nbEdges, area, volume, faces: faceInfos };
    }

    /**
     * Turns a closed shell into a solid, so the volume it encloses becomes a body that can be
     * measured, booleaned and meshed.
     *
     * The shell must be watertight; a shell with gaps produces a solid the kernel cannot use.
     * @param inputs - The closed shell
     * @returns The solid bounded by the shell
     * @group from
     * @shortname solid from closed shell
     * @drawable true
     * @example
     * ```typescript
     * const solid = await bitbybit.occt.shapes.solid.fromClosedShell({ shape: closedShell });
     * ```
     */
    fromClosedShell(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shell>): TopoDS_Solid {
        return this.och.solidsService.fromClosedShell(inputs);
    }

    /**
     * Makes a solid bounded by NURBS faces following the smooth surface of a closed subdivision cage,
     * the patches `subd.limit.toNurbsPatches` gives, joined along shared edges.
     *
     * A cage with a border bounds no volume and is refused; `shapes.shell.fromSubd` makes an open
     * shell of it. Experimental: the inputs may still change.
     * @param inputs - The cage, the continuity, the levels and the tolerance
     * @returns The solid
     * @group from
     * @shortname solid from subd
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({ width: 4, height: 2, length: 2 });
     * const pebble = await bitbybit.occt.shapes.solid.fromSubd({ cage });
     * const volume = await bitbybit.occt.shapes.solid.getSolidVolume({ shape: pebble });
     * ```
     */
    fromSubd(inputs: Inputs.OCCT.SubdToShapeDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.SubdToShapeDto, inputs) as Resolved.OCCT.SubdToShapeDto;
        const tolerance = checkedWithin(resolved.tolerance, "tolerance", { above: 0 });
        const network = this.och.base.subd.limit.toNurbsPatches({ cage: resolved.cage, continuity: resolved.continuity, levels: resolved.levels });
        if (!closesOnItself(network)) {
            throw new InputError("`cage` has a border, so it bounds no volume; `shapes.shell.fromSubd` makes an open shell of it.", "cage");
        }
        const shell: TopoDS_Shell = this.och.converterService.castAndRelease(shellOfCheckedPatches(this.occ, network, tolerance, "shapes.solid.fromSubd"));
        return released([shell], () => this.och.solidsService.fromClosedShell({ shape: shell }));
    }

    /**
     * Sews faces and shells that close a volume into one solid, turned so its material is inside,
     * which builds a body face by face without a boolean.
     *
     * Faces that leave a gap wider than the tolerance, or that close several volumes, are refused.
     * @param inputs - The faces or shells and the sewing tolerance
     * @returns The solid
     * @group from
     * @shortname solid from faces
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.fromFaces({ shapes: [bottom, top, ...sides], tolerance: 1e-7 });
     * ```
     */
    fromFaces(inputs: Inputs.OCCT.SewDto<TopoDS_Shape>): TopoDS_Shape {
        const resolved = resolveDto(Inputs.OCCT.SewDto, inputs) as Resolved.OCCT.SewDto<TopoDS_Shape>;
        return this.och.shellsService.solidFromFacesWithHistory(resolved).shape;
    }

    /**
     * Makes a solid as `fromFaces` does, and reports per shape given which faces of the solid each of
     * its faces became, as `shapes.face.getFaces` numbers both.
     * @param inputs - The faces or shells and the sewing tolerance
     * @returns The solid and one history per shape given
     * @group from
     * @shortname solid from faces with history
     * @drawable false
     * @example
     * ```typescript
     * const { shape, histories } = await bitbybit.occt.shapes.solid.fromFacesWithHistory({ shapes: [bottom, top, ...sides], tolerance: 1e-7 });
     * ```
     */
    fromFacesWithHistory(inputs: Inputs.OCCT.SewDto<TopoDS_Shape>): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SewDto, inputs) as Resolved.OCCT.SewDto<TopoDS_Shape>;
        return this.och.shellsService.solidFromFacesWithHistory(resolved);
    }

    /**
     * Creates a box solid with its sides parallel to the axes.
     *
     * `width` runs along X, `height` along Y (up) and `length` along Z, all in model units. By
     * default the box is centered on `center`; with `originOnCenter` set to false it stands on that
     * point instead, so `center` becomes the middle of the bottom face.
     * @param inputs - Box size, the point it is placed on, and whether it is centered on or stands on it
     * @returns A new solid
     * @group primitives
     * @shortname box
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBox({ width: 10, length: 20, height: 5, center: [0, 0, 0], originOnCenter: true });
     * ```
     */
    createBox(inputs: Inputs.OCCT.BoxDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.BoxDto, inputs) as Resolved.OCCT.BoxDto;
        return this.och.solidsService.createBox(resolved);
    }

    /**
     * Creates a cube solid, a box with all three sides the same size, parallel to the axes.
     *
     * By default the cube is centered on `center`; with `originOnCenter` set to false it stands on
     * that point instead, so `center` becomes the middle of the bottom face.
     * @param inputs - Cube size, the point it is placed on, and whether it is centered on or stands on it
     * @returns A new solid
     * @group primitives
     * @shortname cube
     * @drawable true
     * @example
     * ```typescript
     * const cube = await bitbybit.occt.shapes.solid.createCube({ size: 10, center: [0, 0, 0], originOnCenter: true });
     * ```
     */
    createCube(inputs: Inputs.OCCT.CubeDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.CubeDto, inputs) as Resolved.OCCT.CubeDto;
        return this.och.solidsService.createCube(resolved);
    }

    /**
     * Creates a box solid that starts at a corner point and extends along the positive axes.
     *
     * The corner with the smallest x, y and z sits at `corner`; the box reaches `width` along X,
     * `height` along Y and `length` along Z from there, all in model units.
     * @param inputs - Box size and the corner it grows from
     * @returns A new solid
     * @group primitives
     * @shortname box corner
     * @drawable true
     * @example
     * ```typescript
     * const box = await bitbybit.occt.shapes.solid.createBoxFromCorner({ width: 10, length: 20, height: 5, corner: [0, 0, 0] });
     * ```
     */
    createBoxFromCorner(inputs: Inputs.OCCT.BoxFromCornerDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.BoxFromCornerDto, inputs) as Resolved.OCCT.BoxFromCornerDto;
        return this.och.solidsService.createBoxFromCorner(resolved);
    }

    /**
     * Creates a cylinder solid with a round base at `center`, growing `height` along `direction`.
     *
     * With `originOnCenter` on, the cylinder is shifted back by half its height so `center` sits in
     * its middle. `angle`, in degrees, cuts a wedge out of the full 360 degree round, like a slice
     * of cake.
     * @param inputs - Radius, height, base center, direction, an optional partial angle and whether to center on the point
     * @returns A new solid
     * @group primitives
     * @shortname cylinder
     * @drawable true
     * @example
     * ```typescript
     * const cylinder = await bitbybit.occt.shapes.solid.createCylinder({ radius: 5, height: 20, center: [0, 0, 0], direction: [0, 1, 0], angle: 360, originOnCenter: false });
     * ```
     */
    createCylinder(inputs: Inputs.OCCT.CylinderDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.CylinderDto, inputs) as Resolved.OCCT.CylinderDto;
        return this.och.solidsService.createCylinder(resolved);
    }

    /**
     * Creates one cylinder solid along each line, from its start to its end, all with the same
     * radius.
     *
     * The height of each cylinder is the length of its line.
     * @param inputs - The lines and the radius
     * @returns One solid per line, in the same order
     * @group primitives
     * @shortname cylinders on lines
     * @drawable true
     * @example
     * ```typescript
     * const rods = await bitbybit.occt.shapes.solid.createCylindersOnLines({
     *     lines: [{ start: [0, 0, 0], end: [0, 10, 0] }, { start: [5, 0, 0], end: [5, 10, 0] }],
     *     radius: 0.5,
     * });
     * ```
     */
    createCylindersOnLines(inputs: Inputs.OCCT.CylindersOnLinesDto): TopoDS_Solid[] {
        const resolved = resolveDto(Inputs.OCCT.CylindersOnLinesDto, inputs) as Resolved.OCCT.CylindersOnLinesDto;
        return this.och.solidsService.createCylindersOnLines(resolved);
    }

    /**
     * Creates a sphere solid of the given radius around a center point.
     * @param inputs - Radius and center
     * @returns A new solid
     * @group primitives
     * @shortname sphere
     * @drawable true
     * @example
     * ```typescript
     * const sphere = await bitbybit.occt.shapes.solid.createSphere({ radius: 5, center: [0, 0, 0] });
     * ```
     */
    createSphere(inputs: Inputs.OCCT.SphereDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.SphereDto, inputs) as Resolved.OCCT.SphereDto;
        return this.och.solidsService.createSphere(resolved);
    }

    /**
     * Creates a cone solid, or a truncated cone when both radii are above 0, standing on a round
     * base at `center` and growing `height` along `direction`.
     *
     * `radius1` is the base and `radius2` the top; a top radius of 0 makes a pointed cone. `angle`,
     * in degrees, cuts a wedge out of the full 360 degree round.
     * @param inputs - Base and top radius, height, base center, direction and an optional partial angle
     * @returns A new solid
     * @group primitives
     * @shortname cone
     * @drawable true
     * @example
     * ```typescript
     * const cone = await bitbybit.occt.shapes.solid.createCone({ radius1: 5, radius2: 0, height: 10, center: [0, 0, 0], direction: [0, 1, 0], angle: 360 });
     * ```
     */
    createCone(inputs: Inputs.OCCT.ConeDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.ConeDto, inputs) as Resolved.OCCT.ConeDto;
        return this.och.solidsService.createCone(resolved);
    }

    /**
     * Creates a torus solid, a ring with a round cross-section, centered on `center` with its axis
     * along `direction`.
     *
     * `majorRadius` is the distance from the center to the middle of the tube and `minorRadius` the
     * tube's own radius. `angle`, in degrees, makes a partial ring instead of the full 360 degrees.
     * @param inputs - Major and minor radius, center, direction and an optional partial angle
     * @returns A new solid
     * @group primitives
     * @shortname torus
     * @drawable true
     * @example
     * ```typescript
     * const ring = await bitbybit.occt.shapes.solid.createTorus({ majorRadius: 10, minorRadius: 2, center: [0, 0, 0], direction: [0, 1, 0], angle: 360 });
     * ```
     */
    createTorus(inputs: Inputs.OCCT.TorusDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.TorusDto, inputs) as Resolved.OCCT.TorusDto;
        return this.och.solidsService.createTorus(resolved);
    }

    /**
     * Creates a star-shaped solid by extruding a flat star profile forward and backward along its
     * own normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown. The star itself is built as
     * `shapes.wire.createStarWire` builds it.
     * @param inputs - The star profile and the two extrusion lengths
     * @returns A new solid
     * @group primitives
     * @shortname star
     * @drawable true
     * @example
     * ```typescript
     * const star = await bitbybit.occt.shapes.solid.createStarSolid({
     *     numRays: 5,
     *     outerRadius: 10,
     *     innerRadius: 5,
     *     half: false,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     *     extrusionLengthFront: 2,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createStarSolid(inputs: Inputs.OCCT.StarSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.StarSolidDto, inputs) as Resolved.OCCT.StarSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createStarWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    /**
     * Creates a solid with a regular polygon cross-section by extruding a flat n-gon profile
     * forward and backward along its own normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown.
     * @param inputs - The polygon profile and the two extrusion lengths
     * @returns A new solid
     * @group primitives
     * @shortname n-gon
     * @drawable true
     * @example
     * ```typescript
     * const hexPrism = await bitbybit.occt.shapes.solid.createNGonSolid({
     *     nrCorners: 6,
     *     radius: 5,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     *     extrusionLengthFront: 10,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createNGonSolid(inputs: Inputs.OCCT.NGonSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.NGonSolidDto, inputs) as Resolved.OCCT.NGonSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createNGonWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    /**
     * Creates a solid with a parallelogram cross-section by extruding a flat parallelogram profile
     * forward and backward along its own normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown.
     * @param inputs - The parallelogram profile and the two extrusion lengths
     * @returns A new solid
     * @group primitives
     * @shortname parallelogram
     * @drawable true
     * @example
     * ```typescript
     * const slab = await bitbybit.occt.shapes.solid.createParallelogramSolid({
     *     width: 10,
     *     height: 5,
     *     angle: 15,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     *     aroundCenter: true,
     *     extrusionLengthFront: 2,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createParallelogramSolid(inputs: Inputs.OCCT.ParallelogramSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.ParallelogramSolidDto, inputs) as Resolved.OCCT.ParallelogramSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createParallelogramWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    /**
     * Creates a heart-shaped solid by extruding a flat heart profile forward and backward along its
     * own normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown.
     * @param inputs - The heart profile and the two extrusion lengths
     * @returns A new solid
     * @group primitives
     * @shortname heart
     * @drawable true
     * @example
     * ```typescript
     * const heart = await bitbybit.occt.shapes.solid.createHeartSolid({
     *     sizeApprox: 10,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     *     extrusionLengthFront: 2,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createHeartSolid(inputs: Inputs.OCCT.HeartSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.HeartSolidDto, inputs) as Resolved.OCCT.HeartSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createHeartWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    /**
     * Creates a Christmas tree-shaped solid by extruding a flat tree profile forward and backward
     * along its own normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown.
     * @param inputs - The tree profile and the two extrusion lengths
     * @returns A new solid
     * @group primitives
     * @shortname christmas tree
     * @drawable true
     * @example
     * ```typescript
     * const tree = await bitbybit.occt.shapes.solid.createChristmasTreeSolid({
     *     height: 10,
     *     innerDist: 1.5,
     *     outerDist: 3,
     *     nrSkirts: 5,
     *     trunkHeight: 1,
     *     trunkWidth: 1,
     *     half: false,
     *     rotation: 0,
     *     origin: [0, 0, 0],
     *     direction: [0, 1, 0],
     *     extrusionLengthFront: 2,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createChristmasTreeSolid(inputs: Inputs.OCCT.ChristmasTreeSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.ChristmasTreeSolidDto, inputs) as Resolved.OCCT.ChristmasTreeSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createChristmasTreeWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    /**
     * Creates an L-shaped solid by extruding a flat L profile forward and backward along its own
     * normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown.
     * @param inputs - The L profile and the two extrusion lengths
     * @returns A new solid
     * @group primitives
     * @shortname L-polygon
     * @drawable true
     * @example
     * ```typescript
     * const bracket = await bitbybit.occt.shapes.solid.createLPolygonSolid({
     *     widthFirst: 10,
     *     lengthFirst: 20,
     *     widthSecond: 10,
     *     lengthSecond: 15,
     *     align: Bit.Inputs.OCCT.directionEnum.outside,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 1, 0],
     *     extrusionLengthFront: 2,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createLPolygonSolid(inputs: Inputs.OCCT.LPolygonSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.LPolygonSolidDto, inputs) as Resolved.OCCT.LPolygonSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createLPolygonWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    /**
     * Creates an I-beam by extruding its flat profile forward and backward along its own normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown.
     * @param inputs - The I-beam profile and the two extrusion lengths
     * @returns A new solid
     * @group beam
     * @shortname I-beam profile
     * @drawable true
     * @example
     * ```typescript
     * const beam = await bitbybit.occt.shapes.solid.createIBeamProfileSolid({
     *     width: 10,
     *     height: 20,
     *     flangeThickness: 1,
     *     webThickness: 1,
     *     alignment: Bit.Inputs.Base.basicAlignmentEnum.midMid,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 0, 1],
     *     extrusionLengthFront: 100,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createIBeamProfileSolid(inputs: Inputs.OCCT.IBeamProfileSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.IBeamProfileSolidDto, inputs) as Resolved.OCCT.IBeamProfileSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createIBeamProfileWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    /**
     * Creates an H-beam by extruding its flat profile forward and backward along its own normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown.
     * @param inputs - The H-beam profile and the two extrusion lengths
     * @returns A new solid
     * @group beam
     * @shortname H-beam profile
     * @drawable true
     * @example
     * ```typescript
     * const beam = await bitbybit.occt.shapes.solid.createHBeamProfileSolid({
     *     width: 20,
     *     height: 20,
     *     flangeThickness: 1,
     *     webThickness: 1,
     *     alignment: Bit.Inputs.Base.basicAlignmentEnum.midMid,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 0, 1],
     *     extrusionLengthFront: 100,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createHBeamProfileSolid(inputs: Inputs.OCCT.HBeamProfileSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.HBeamProfileSolidDto, inputs) as Resolved.OCCT.HBeamProfileSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createHBeamProfileWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    /**
     * Creates a T-beam by extruding its flat profile forward and backward along its own normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown.
     * @param inputs - The T-beam profile and the two extrusion lengths
     * @returns A new solid
     * @group beam
     * @shortname T-beam profile
     * @drawable true
     * @example
     * ```typescript
     * const beam = await bitbybit.occt.shapes.solid.createTBeamProfileSolid({
     *     width: 10,
     *     height: 20,
     *     flangeThickness: 1,
     *     webThickness: 1,
     *     alignment: Bit.Inputs.Base.basicAlignmentEnum.midMid,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 0, 1],
     *     extrusionLengthFront: 100,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createTBeamProfileSolid(inputs: Inputs.OCCT.TBeamProfileSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.TBeamProfileSolidDto, inputs) as Resolved.OCCT.TBeamProfileSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createTBeamProfileWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    /**
     * Creates a U-beam by extruding its flat profile forward and backward along its own normal.
     *
     * `extrusionLengthFront` and `extrusionLengthBack` say how far it grows each way, in model
     * units; at least one must be above 0 or an error is thrown.
     * @param inputs - The U-beam profile and the two extrusion lengths
     * @returns A new solid
     * @group beam
     * @shortname U-beam profile
     * @drawable true
     * @example
     * ```typescript
     * const beam = await bitbybit.occt.shapes.solid.createUBeamProfileSolid({
     *     width: 10,
     *     height: 20,
     *     flangeThickness: 1,
     *     webThickness: 1,
     *     flangeWidth: 3,
     *     alignment: Bit.Inputs.Base.basicAlignmentEnum.midMid,
     *     rotation: 0,
     *     center: [0, 0, 0],
     *     direction: [0, 0, 1],
     *     extrusionLengthFront: 100,
     *     extrusionLengthBack: 0,
     * });
     * ```
     */
    createUBeamProfileSolid(inputs: Inputs.OCCT.UBeamProfileSolidDto): TopoDS_Solid {
        const resolved = resolveDto(Inputs.OCCT.UBeamProfileSolidDto, inputs) as Resolved.OCCT.UBeamProfileSolidDto;
        return this.extrudeOutlineToSolid(this.och.wiresService.createUBeamProfileWire(resolved), resolved.extrusionLengthFront, resolved.extrusionLengthBack);
    }

    private extrudeOutlineToSolid(outline: TopoDS_Shape, lengthFront: number, lengthBack: number): TopoDS_Solid {
        try {
            return this.extrudeFaceToSolid(this.och.facesService.createFaceFromWire({ shape: outline, planar: true }), lengthFront, lengthBack);
        } finally {
            outline.delete();
        }
    }

    private extrudeFaceToSolid(face: TopoDS_Shape, lengthFront: number, lengthBack: number): TopoDS_Solid {
        try {
            if (lengthFront === 0 && lengthBack === 0) {
                throw new Error("Cannot create solid: both extrusionLengthFront and extrusionLengthBack are 0");
            }
            const front = Math.max(lengthFront, 0);
            const back = Math.max(lengthBack, 0);
            if (front + back <= 0) {
                throw new Error("Cannot create solid: extrusion lengths must be positive");
            }
            const normal = this.normalAtMiddleOf(face);
            const start = back > 0
                ? this.och.transformsService.translate({ shape: face, translation: scale3(normal, -back) })
                : face;
            const along = scale3(normal, front + back);
            const vector = new this.occ.gp_Vec(along[0], along[1], along[2]);
            try {
                const prism = new this.occ.BRepPrimAPI_MakePrism(start, vector);
                try {
                    return this.och.converterService.castAndRelease(prism.Shape());
                } finally {
                    prism.delete();
                }
            } finally {
                vector.delete();
                if (start !== face) {
                    start.delete();
                }
            }
        } finally {
            face.delete();
        }
    }

    private normalAtMiddleOf(face: TopoDS_Shape): Base.Vector3 {
        const faceCasted = this.occ.CastToFace(face);
        try {
            const uMin = this.och.facesService.getUMinBound({ shape: faceCasted });
            const uMax = this.och.facesService.getUMaxBound({ shape: faceCasted });
            const vMin = this.och.facesService.getVMinBound({ shape: faceCasted });
            const vMax = this.och.facesService.getVMaxBound({ shape: faceCasted });
            const uMid = (uMin + uMax) / 2;
            const vMid = (vMin + vMax) / 2;
            return this.och.facesService.normalOnUV({ shape: faceCasted, paramU: (uMid - uMin) / (uMax - uMin), paramV: (vMid - vMin) / (vMax - vMin) });
        } finally {
            faceCasted.delete();
        }
    }

    /**
     * Measures the total area of all the faces of a solid.
     * @param inputs - The solid
     * @returns The surface area in square model units
     * @group get
     * @shortname area
     * @drawable false
     * @example
     * ```typescript
     * const area = await bitbybit.occt.shapes.solid.getSolidSurfaceArea({ shape: box });
     * ```
     */
    getSolidSurfaceArea(inputs: Inputs.OCCT.ShapeDto<TopoDS_Solid>): number {
        return this.och.solidsService.getSolidSurfaceArea(inputs);
    }

    /**
     * Measures the volume a solid encloses, in cubic model units.
     * @param inputs - The solid
     * @returns The volume in cubic model units
     * @group get
     * @shortname volume
     * @drawable false
     * @example
     * ```typescript
     * const volume = await bitbybit.occt.shapes.solid.getSolidVolume({ shape: box });
     * ```
     */
    getSolidVolume(inputs: Inputs.OCCT.ShapeDto<TopoDS_Solid>): number {
        return this.och.solidsService.getSolidVolume(inputs);
    }

    /**
     * Measures the volume of each solid in a list.
     * @param inputs - The solids
     * @returns One volume per solid, in the same order
     * @group get
     * @shortname volumes
     * @drawable false
     * @example
     * ```typescript
     * const volumes = await bitbybit.occt.shapes.solid.getSolidsVolumes({ shapes: [box, sphere] });
     * ```
     */
    getSolidsVolumes(inputs: Inputs.OCCT.ShapesDto<TopoDS_Solid>): number[] {
        return this.och.solidsService.getSolidsVolumes(inputs);
    }

    /**
     * Finds the center of mass of a solid, treating it as filled with material of uniform density.
     * @param inputs - The solid
     * @returns The center of mass point
     * @group get
     * @shortname center of mass
     * @drawable true
     * @example
     * ```typescript
     * const center = await bitbybit.occt.shapes.solid.getSolidCenterOfMass({ shape: box });
     * ```
     */
    getSolidCenterOfMass(inputs: Inputs.OCCT.ShapeDto<TopoDS_Solid>): Base.Point3 {
        return this.och.solidsService.getSolidCenterOfMass(inputs);
    }

    /**
     * Finds the center of mass of each solid in a list, treating each as filled with material of
     * uniform density.
     * @param inputs - The solids
     * @returns One point per solid, in the same order
     * @group get
     * @shortname centers of mass
     * @drawable true
     * @example
     * ```typescript
     * const centers = await bitbybit.occt.shapes.solid.getSolidsCentersOfMass({ shapes: [box, sphere] });
     * ```
     */
    getSolidsCentersOfMass(inputs: Inputs.OCCT.ShapesDto<TopoDS_Solid>): Base.Point3[] {
        return this.och.solidsService.getSolidsCentersOfMass(inputs);
    }

    /**
     * Lists the solids inside any shape, such as the bodies of a compound or the result of a
     * boolean.
     *
     * A shape that is itself a solid gives a list with that one solid.
     * @param inputs - The shape to take the solids from
     * @returns The solids found in the shape
     * @group get
     * @shortname solids
     * @drawable true
     * @example
     * ```typescript
     * const solids = await bitbybit.occt.shapes.solid.getSolids({ shape: compound });
     * ```
     */
    getSolids(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shape>): TopoDS_Solid[] {
        return this.och.solidsService.getSolids(inputs);
    }

    /**
     * Keeps the points that lie inside, on the surface of, or outside a solid, as chosen by the
     * `keepIn`, `keepOn` and `keepOut` flags.
     *
     * A point counts as on the surface when it is within `tolerance` of it. Points the kernel
     * cannot classify are kept only with `keepUnknown`.
     * @param inputs - The solid, the points, the tolerance and which classes of point to keep
     * @returns The points that passed the filter, in their original order
     * @group filter
     * @shortname filter solid points
     * @drawable true
     * @example
     * ```typescript
     * const inside = await bitbybit.occt.shapes.solid.filterSolidPoints({
     *     shape: box,
     *     points: [[0, 0, 0], [100, 0, 0]],
     *     tolerance: 1e-7,
     *     keepIn: true,
     *     keepOn: false,
     *     keepOut: false,
     *     keepUnknown: false,
     * });
     * ```
     */
    filterSolidPoints(inputs: Inputs.OCCT.FilterSolidPointsDto<TopoDS_Solid>): Base.Point3[] {
        const resolved = resolveDto(Inputs.OCCT.FilterSolidPointsDto, inputs) as Resolved.OCCT.FilterSolidPointsDto<TopoDS_Solid>;
        return this.och.solidsService.filterSolidPoints(resolved);
    }
}

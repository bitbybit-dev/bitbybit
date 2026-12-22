import type { BitbybitOcctModule, TopoDS_Face, TopoDS_Shape, TopoDS_Shell } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../occ-helper";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { resolveDto } from "@bitbybit-dev/base";
import { checkedWithin } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import type * as Resolved from "../../api/resolved-inputs";
import { released } from "../base/release";
import { shellOfCheckedPatches, shellOfPatches } from "../base/nurbs-nets";
import { unwrappedCage } from "../base/subd-unwrap";

/**
 * Shells in OpenCascade: sets of faces joined along their edges. A shell that closes on itself with
 * no gaps bounds a volume and can become a solid with `shapes.solid.fromClosedShell`; an open shell
 * is a surface with a rim. Build one by sewing faces together, check whether it is closed and
 * measure its area.
 */
export class OCCTShell {

    constructor(
        private readonly occ: BitbybitOcctModule,
        private readonly och: OccHelper
    ) {
    }

    /**
     * Collects diagnostic facts about a shell: whether it is valid, how many faces and edges it
     * has, its total area and, for every face, the surface type, degrees, control point counts,
     * bounds and area.
     *
     * An empty or null shape gives a report marked invalid with zero counts.
     * @param inputs - The shell to inspect
     * @returns The report with counts, area and one entry per face
     * @group debug
     * @shortname shell debug info
     * @drawable false
     * @example
     * ```typescript
     * const info = await bitbybit.occt.shapes.shell.debugInfo({ shape: shell });
     * ```
     */
    debugInfo(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shell>): Models.OCCT.ShellDebugInfo {
        if (!inputs.shape || inputs.shape.IsNull()) {
            return { valid: false, nbFaces: 0, nbEdges: 0, area: 0, faces: [] };
        }
        const faces = this.och.shapeGettersService.getFaces({ shape: inputs.shape });
        const faceInfos = released(faces, () => faces.map((f) => JSON.parse(this.occ.FaceDebugInfoJson(f)) as Models.OCCT.FaceDebugInfo));
        const nbEdges = this.occ.CountSubShapes(inputs.shape, this.occ.TopAbs_ShapeEnum.EDGE, true);
        const area = faceInfos.reduce((sum, f) => sum + (f.area ?? 0), 0);
        return { valid: true, nbFaces: faces.length, nbEdges, area, faces: faceInfos };
    }

    /**
     * Joins faces into a shell by sewing their edges together where they meet within the tolerance.
     *
     * Faces further apart than the tolerance stay unjoined, so a closed shell may come out open; a
     * larger tolerance sews more. A lone face comes back as that face, and faces that do not all
     * join as a compound of what did.
     * @param inputs - The faces and the sewing tolerance
     * @returns The shell, or the face or compound when the faces do not join into one
     * @group create
     * @shortname sew
     * @drawable true
     * @example
     * ```typescript
     * const shell = await bitbybit.occt.shapes.shell.sewFaces({ shapes: [top, bottom, side], tolerance: 1e-7 });
     * ```
     */
    sewFaces(inputs: Inputs.OCCT.SewDto<TopoDS_Face>): TopoDS_Shell {
        const resolved = resolveDto(Inputs.OCCT.SewDto, inputs) as Resolved.OCCT.SewDto<TopoDS_Face>;
        return this.och.shellsService.sewFaces(resolved);
    }

    /**
     * Sews faces and shells as `sewFaces` does, and reports per shape given which faces of the sewn
     * shape each of its faces became.
     *
     * `histories[i].faces[j]` lists the result faces face `j` of shape `i` became, as
     * `shapes.face.getFaces` numbers both.
     * @param inputs - The faces or shells and the sewing tolerance
     * @returns The sewn shape and one history per shape given
     * @group create
     * @shortname sew with history
     * @drawable false
     * @example
     * ```typescript
     * const { shape, histories } = await bitbybit.occt.shapes.shell.sewFacesWithHistory({ shapes: [top, bottom, side], tolerance: 1e-7 });
     * const sewnTop = histories[0].faces[0];
     * ```
     */
    sewFacesWithHistory(inputs: Inputs.OCCT.SewDto<TopoDS_Shape>): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
        const resolved = resolveDto(Inputs.OCCT.SewDto, inputs) as Resolved.OCCT.SewDto<TopoDS_Shape>;
        return this.och.shellsService.sewFacesWithHistory(resolved);
    }

    /**
     * Joins NURBS patches into one shell, each seam becoming one edge the two patches share.
     *
     * A seam names two patch sides that run along the same curve within `tolerance`; no control
     * point moves to close a gap. A shell that closes is turned outward, ready for
     * `shapes.solid.fromClosedShell`. Experimental: the inputs may still change.
     * @param inputs - The patches, the seams that join their sides and the tolerance
     * @returns The shell
     * @group create
     * @shortname from nurbs patches
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const net = (bulge: number) => [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => [i * 3, j * 3, i % 3 === 0 || j % 3 === 0 ? 0 : bulge] as Bit.Inputs.Base.Point3));
     * const top = bitbybit.nurbs.surface.create({ degreeU: 3, degreeV: 3, poles: net(2) });
     * const bottom = bitbybit.nurbs.surface.create({ degreeU: 3, degreeV: 3, poles: net(-2) });
     * const seams = (["uStart", "uEnd", "vStart", "vEnd"] as const).map(side => ({ patch: 0, side, otherPatch: 1, otherSide: side }));
     * const pillow = await bitbybit.occt.shapes.shell.fromNurbsPatches({ patches: [top, bottom], seams });
     * ```
     */
    fromNurbsPatches(inputs: Inputs.OCCT.ShellFromNurbsPatchesDto): TopoDS_Shell {
        const resolved = resolveDto(Inputs.OCCT.ShellFromNurbsPatchesDto, inputs) as Resolved.OCCT.ShellFromNurbsPatchesDto;
        return this.och.converterService.castAndRelease(shellOfPatches(this.occ, resolved, resolved.tolerance, "shapes.shell.fromNurbsPatches"));
    }

    /**
     * Makes a shell of NURBS faces following the smooth surface of a subdivision cage, the patches
     * `subd.limit.toNurbsPatches` gives, each seam one shared edge.
     *
     * A cage that closes on itself gives a closed shell, turned outward; `shapes.solid.fromSubd` makes
     * the solid in one step. Experimental: the inputs may still change.
     * @param inputs - The cage, the continuity, the levels and the tolerance
     * @returns The shell
     * @group create
     * @shortname from subd
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.plane({ width: 4, length: 4 });
     * const sheet = await bitbybit.occt.shapes.shell.fromSubd({ cage });
     * ```
     */
    fromSubd(inputs: Inputs.OCCT.SubdToShapeDto): TopoDS_Shell {
        const resolved = resolveDto(Inputs.OCCT.SubdToShapeDto, inputs) as Resolved.OCCT.SubdToShapeDto;
        const tolerance = checkedWithin(resolved.tolerance, "tolerance", { above: 0 });
        const network = this.och.base.subd.limit.toNurbsPatches({ cage: resolved.cage, continuity: resolved.continuity, levels: resolved.levels });
        return this.och.converterService.castAndRelease(shellOfCheckedPatches(this.occ, network, tolerance, "shapes.shell.fromSubd"));
    }

    /**
     * Lays a subdivision cage's faces flat as texture coordinates, so an image runs unbroken across
     * every edge that is not a seam.
     *
     * Faces between seams stay in one piece at their size in space, turned so images stand upright. A
     * closed cage needs seams that let it open, or its piece overlaps itself. Experimental: the inputs
     * may still change.
     * @param inputs - The cage, the edges to cut and how much of the model one image spans
     * @returns A new cage with these texture coordinates in place of any it had, everything else as it was
     * @group create
     * @shortname unwrap subd
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({ width: 2, height: 2, length: 2 });
     * const top = bitbybit.subd.select.facesFacing({ cage, direction: [0, 1, 0], angle: 10 });
     * const seams = bitbybit.subd.select.edgesOfFaces({ cage, faces: top });
     * const unwrapped = await bitbybit.occt.shapes.shell.unwrapSubd({ cage, seams });
     * ```
     */
    unwrapSubd(inputs: Inputs.OCCT.UnwrapSubdDto): Inputs.Base.SubdCage {
        const resolved = resolveDto(Inputs.OCCT.UnwrapSubdDto, inputs);
        return unwrappedCage(this.occ, resolved, "shapes.shell.unwrapSubd");
    }

    /**
     * Tells whether a shell closes on itself with no gaps, which is what a solid needs.
     * @param inputs - The shell
     * @returns True when the shell is closed
     */
    isClosed(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shell>): boolean {
        return this.occ.BRep_Tool_IsClosed(inputs.shape);
    }

    /**
     * Measures the total area of all the faces of a shell, in square model units.
     * @param inputs - The shell
     * @returns The surface area
     * @group get
     * @shortname area
     * @drawable false
     * @example
     * ```typescript
     * const area = await bitbybit.occt.shapes.shell.getShellSurfaceArea({ shape: shell });
     * ```
     */
    getShellSurfaceArea(inputs: Inputs.OCCT.ShapeDto<TopoDS_Shell>): number {
        return this.och.shellsService.getShellSurfaceArea(inputs);
    }
}

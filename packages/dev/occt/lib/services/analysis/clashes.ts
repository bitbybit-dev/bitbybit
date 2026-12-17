import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../occ-helper";
import * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type * as Resolved from "../../api/resolved-inputs";
import { resolveDto } from "@bitbybit-dev/base";
import { checkedNumber, checkedWithin } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import { checkedShape, checkedShapes } from "../base/input-checks";
import { clashOf } from "../base/surface-analysis";
import { readKernelException } from "../../kernel-exception";
import { classifiedStates, meshableSolid, meshErrorFrom, once, pairNeedsMeasuring, placedBox, refinedMeshes, trianglesOf } from "./clash-candidates";
import type { ClashItem } from "./clash-types";

/**
 * Finding shapes and faces that overlap or come closer than a clearance: pairs among a list of
 * placed shapes, faces of two shapes within a distance of each other, and faces of one shape that
 * cut through each other. Each clash names the two items by index with the distance between them
 * and, for solids, the volume they share.
 */
export class OCCTAnalysisClashes {

    constructor(
        private readonly occ: BitbybitOcctModule,
        private readonly och: OccHelper,
    ) { }

    /**
     * Finds every pair among a list of shapes that overlap, touch or come within a clearance of each
     * other, such as colliding parts.
     *
     * A clash names the two by their positions in the list, from 0, with their distance, 0 where they
     * touch, overlap or nest, and the volume two solids share. Meshes rule out pairs first.
     * @param inputs - The shapes, the clearance and whether meshes rule pairs out first
     * @returns The clashing pairs, in list order
     * @group clashes
     * @shortname clashes between shapes
     * @drawable false
     * @example
     * ```typescript
     * const clashes = await bitbybit.occt.analysis.clashes.betweenShapes({ shapes: [bracket, bolt, plate], clearance: 0.5 });
     * const overlapping = clashes.filter(clash => clash.volume > 0);
     * ```
     */
    betweenShapes(inputs: Inputs.OCCT.ClashesBetweenShapesDto<TopoDS_Shape>): Models.OCCT.Clash[] {
        const resolved = resolveDto(Inputs.OCCT.ClashesBetweenShapesDto, inputs) as Resolved.OCCT.ClashesBetweenShapesDto<TopoDS_Shape>;
        const shapes = checkedShapes(resolved.shapes);
        const clearance = checkedNumber(resolved.clearance, "clearance", 0);
        if (resolved.prefilter === false || shapes.length < 2) {
            return this.occ.ClashesBetween(shapes, clearance).map(clashOf);
        }
        const items = shapes.map(shape => this.clashItemOf(shape));
        try {
            return shapes.flatMap((first, a) => shapes.slice(a + 1).flatMap((second, offset) => {
                const b = a + 1 + offset;
                const measured = pairNeedsMeasuring(items[a]!, items[b]!, clearance, precision => this.occ.FacesWithin(first, second, clearance, precision).length);
                return measured ? this.occ.ClashesBetween([first, second], clearance).map(found => clashOf({ ...found, indexA: a, indexB: b })) : [];
            }));
        } catch (thrown) {
            if (readKernelException(this.occ, thrown) === thrown) {
                throw thrown;
            }
            return this.occ.ClashesBetween(shapes, clearance).map(clashOf);
        }
    }

    /**
     * Finds the faces of one shape that come within a clearance of faces of another, each pair
     * measured exactly.
     *
     * A clash names a face of each as `shapes.face.getFaces` numbers them, sorted by the first shape's
     * face. Candidates come from meshes of copies at `precision`, so the shapes given stay unmeshed;
     * faces without a surface take no part.
     * @param inputs - The two shapes, the clearance and the meshing precision
     * @returns The pairs of faces within the clearance
     * @group clashes
     * @shortname faces within
     * @drawable false
     * @example
     * ```typescript
     * const tooClose = await bitbybit.occt.analysis.clashes.facesWithin({ shapeA: housing, shapeB: board, clearance: 0.2, precision: 0.01 });
     * ```
     */
    facesWithin(inputs: Inputs.OCCT.FacesWithinDto<TopoDS_Shape>): Models.OCCT.Clash[] {
        const resolved = resolveDto(Inputs.OCCT.FacesWithinDto, inputs) as Resolved.OCCT.FacesWithinDto<TopoDS_Shape>;
        const shapeA = checkedShape(resolved.shapeA, "shapeA");
        const shapeB = checkedShape(resolved.shapeB, "shapeB");
        const clearance = checkedNumber(resolved.clearance, "clearance", 0);
        const precision = checkedWithin(resolved.precision, "precision", { above: 0 });
        return this.occ.FacesWithin(shapeA, shapeB, clearance, precision).map(clashOf);
    }

    /**
     * Finds the pairs of faces of one shape that cross each other anywhere but along an edge they
     * share.
     *
     * A clash names the two faces as `shapes.face.getFaces` numbers them, with both points at one
     * place on their crossing. Candidates come from a mesh of a copy at `precision` and are confirmed
     * exactly; a mere touch can be missed.
     * @param inputs - The shape and the meshing precision
     * @returns The pairs of crossing faces
     * @group clashes
     * @shortname self intersections
     * @drawable false
     * @example
     * ```typescript
     * const crossings = await bitbybit.occt.analysis.clashes.selfIntersections({ shape: sweep, precision: 0.01 });
     * const isClean = crossings.length === 0;
     * ```
     */
    selfIntersections(inputs: Inputs.OCCT.SelfIntersectionsDto<TopoDS_Shape>): Models.OCCT.Clash[] {
        const resolved = resolveDto(Inputs.OCCT.SelfIntersectionsDto, inputs) as Resolved.OCCT.SelfIntersectionsDto<TopoDS_Shape>;
        const shape = checkedShape(resolved.shape);
        const precision = checkedWithin(resolved.precision, "precision", { above: 0 });
        return this.occ.SelfIntersections(shape, precision).map(clashOf);
    }

    private clashItemOf(shape: TopoDS_Shape): ClashItem {
        const box = once(() => Array.from(this.occ.BoundingBoxOf(shape)));
        return {
            box: once(() => placedBox(box(), undefined)),
            meshable: once(() => meshableSolid(this.occ, shape)),
            mesh: once(() => refinedMeshes(precision => trianglesOf(this.och.meshingService.shapeToMesh({ shape, precision, upAxis: Inputs.Base.upAxisConversionEnum.keep, computeMetadata: false, keepMeshData: false })), meshErrorFrom(box()))),
            states: points => classifiedStates(this.occ, shape, points),
        };
    }
}

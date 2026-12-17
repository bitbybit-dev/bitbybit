import type * as Inputs from "../../inputs";
import { subdSignature } from "../helpers/subd/compile";
import { subdControlNet, subdFaceIds, subdInfo, subdPointIds, subdPointsOf } from "../helpers/subd/info";

/**
 * Reads what a subdivision cage is made of: its counts, valences, irregular points, open boundaries
 * and the budget its topology sets, a signature that changes when its faces, creases or corners do,
 * its faces as closed polylines, the positions of named points, and the ids of its points and faces.
 * Experimental: the methods and the shape of the data may still change.
 * @beta
 */
export class SubdInspect {

    /**
     * Counts what a subdivision cage is made of and finds where it is not a regular grid of quads:
     * each point's valence, the irregular points, the open boundaries and the budget for irregular
     * points.
     *
     * On a closed cage of quads the budget says how far valences must stray from 4: 8 for a
     * sphere-like shape, 0 for a torus.
     * @param inputs - The cage
     * @returns The counts, valences, irregular points, boundaries and budget
     * @group inspect
     * @shortname info
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({ widthSpans: 2, heightSpans: 2, lengthSpans: 2 });
     * const info = bitbybit.subd.inspect.info({ cage });
     * const irregular = info.extraordinaryPoints;
     * ```
     */
    info(inputs: Inputs.Subd.SubdCageDto): Inputs.Base.SubdInfo {
        return subdInfo(inputs.cage);
    }

    /**
     * Gives a short text that names the shape of a subdivision cage's topology: it changes when the
     * faces, the creases or the corners change, and stays when only the points move.
     *
     * A compiled map carries the signature of the cage it was compiled from, so comparing the two
     * says whether the map still fits.
     * @param inputs - The cage
     * @returns The signature
     * @group inspect
     * @shortname signature
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.torus({});
     * const map = bitbybit.subd.limit.compile({ cage, level: 2 });
     * const fits = bitbybit.subd.inspect.signature({ cage }) === map.signature;
     * ```
     */
    signature(inputs: Inputs.Subd.SubdCageDto): string {
        return subdSignature(inputs.cage);
    }

    /**
     * Gives every face of a subdivision cage as a closed polyline through its points, in the order
     * of the cage's faces, for drawing the cage over its smooth surface.
     * @param inputs - The cage
     * @returns One closed polyline per face
     * @group inspect
     * @shortname control net
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.sphere({ radius: 2 });
     * const net = bitbybit.subd.inspect.controlNet({ cage });
     * ```
     */
    controlNet(inputs: Inputs.Subd.SubdCageDto): Inputs.Base.Polyline3[] {
        return subdControlNet(inputs.cage);
    }

    /**
     * Gives the positions of the points of a subdivision cage named by their ids, in the order of
     * the ids.
     * @param inputs - The cage and the ids of the points
     * @returns The positions of the points
     * @group inspect
     * @shortname points of
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const corners = bitbybit.subd.inspect.pointsOf({ cage, ids: ["p0", "p7"] });
     * ```
     */
    pointsOf(inputs: Inputs.Subd.SubdPointIdsDto): Inputs.Base.Point3[] {
        return subdPointsOf(inputs.cage, inputs.ids);
    }

    /**
     * Gives the id of every point of a subdivision cage, in the order of its points, so the n-th id
     * names the n-th point.
     * @param inputs - The cage
     * @returns The ids of the points
     * @group inspect
     * @shortname point ids
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const ids = bitbybit.subd.inspect.pointIds({ cage });
     * const points = bitbybit.subd.inspect.pointsOf({ cage, ids });
     * ```
     */
    pointIds(inputs: Inputs.Subd.SubdCageDto): string[] {
        return subdPointIds(inputs.cage);
    }

    /**
     * Gives the id of every face of a subdivision cage, in the order of its faces.
     * @param inputs - The cage
     * @returns The ids of the faces
     * @group inspect
     * @shortname face ids
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const cage = bitbybit.subd.create.box({});
     * const faces = bitbybit.subd.inspect.faceIds({ cage });
     * const edges = bitbybit.subd.select.edgesOfFaces({ cage, faces });
     * ```
     */
    faceIds(inputs: Inputs.Subd.SubdCageDto): string[] {
        return subdFaceIds(inputs.cage);
    }
}

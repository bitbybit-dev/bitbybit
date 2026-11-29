import type { BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTVoronoi } from "./voronoi/voronoi";

/**
 * Patterns and cells generated from points and rules, grouped by family: `voronoi` divides a face or
 * a solid into the cells nearest each seed point, and builds their edges, joins and perforations.
 */
export class OCCTPatterns {
    /** Experimental: Voronoi cells, Delaunay joins and perforations of faces and solids, whose methods and report may still change. @beta */
    public readonly voronoi: OCCTVoronoi;

    constructor(occ: BitbybitOcctModule) {
        this.voronoi = new OCCTVoronoi(occ);
    }
}

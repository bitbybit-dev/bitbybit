import type { BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { OCCTDifferentialGrowth } from "./differential-growth/differential-growth";
import { OCCTPatternFields } from "./fields/fields";
import { OCCTReactionDiffusion } from "./reaction-diffusion/reaction-diffusion";
import { OCCTVoronoi } from "./voronoi/voronoi";

/**
 * Patterns and cells generated from points and rules, grouped by family: `voronoi` divides a face or
 * a solid into the cells nearest each seed point, and builds their edges, joins and perforations;
 * `reactionDiffusion` grows spots, holes and mazes on a face; `differentialGrowth` grows a folded
 * curve inside a face; `fields` makes the affectors that grade all three.
 */
export class OCCTPatterns {
    /** Experimental: Voronoi cells, Delaunay joins and perforations of faces and solids, whose methods and report may still change. @beta */
    public readonly voronoi: OCCTVoronoi;
    /** Experimental: reaction-diffusion fields, outlines, regions and perforations of planar faces, whose methods and reports may still change. @beta */
    public readonly reactionDiffusion: OCCTReactionDiffusion;
    /** Experimental: differential growth of a curve inside a planar face, whose methods and report may still change. @beta */
    public readonly differentialGrowth: OCCTDifferentialGrowth;
    /** Experimental: affectors and the fields they make, which grade the other patterns, whose methods may still change. @beta */
    public readonly fields: OCCTPatternFields;

    constructor(occ: BitbybitOcctModule) {
        this.voronoi = new OCCTVoronoi(occ);
        this.reactionDiffusion = new OCCTReactionDiffusion(occ);
        this.differentialGrowth = new OCCTDifferentialGrowth(occ);
        this.fields = new OCCTPatternFields(occ);
    }
}

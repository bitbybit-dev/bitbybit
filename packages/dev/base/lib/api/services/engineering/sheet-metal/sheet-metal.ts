import { EngineeringBends } from "./bends";

/**
 * Sheet metal by its numbers, with no CAD kernel needed: `bends` holds the arithmetic of bends in
 * formed sheet, from bend allowances and setbacks to the K-factor a shop's table implies and the
 * section of a flange. Lengths are in model units and angles in degrees.
 * `occt.fabrication.sheetMetal` builds sheet parts as solids.
 * @beta
 */
export class EngineeringSheetMetal {
    public readonly bends: EngineeringBends;

    constructor() {
        this.bends = new EngineeringBends();
    }
}

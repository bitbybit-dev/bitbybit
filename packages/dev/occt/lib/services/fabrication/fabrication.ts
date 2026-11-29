import type { BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { OccHelper } from "../../occ-helper";
import type { OCCTSelect } from "../select/select";
import { OCCTSheetMetal } from "./sheet-metal/sheet-metal";

/**
 * Parts built the way a shop makes them, grouped by process: `sheetMetal` builds sheet metal parts,
 * flat regions of one thickness joined by bends, with their flanges, hems, folds, cuts and forms.
 */
export class OCCTFabrication {
    /** Experimental: sheet metal parts and their records, whose operations may still change. @beta */
    public readonly sheetMetal: OCCTSheetMetal;

    constructor(occ: BitbybitOcctModule, och: OccHelper, select: OCCTSelect) {
        this.sheetMetal = new OCCTSheetMetal(occ, och, select);
    }
}

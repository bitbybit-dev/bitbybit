import { EngineeringMechanical } from "./mechanical/mechanical";
import { EngineeringSheetMetal } from "./sheet-metal/sheet-metal";

/**
 * Engineering knowledge by its numbers, grouped by domain, with no CAD kernel needed. `mechanical`
 * holds the machine elements: gears and racks, fasteners and threads, ball bearings, keys, retaining
 * rings, splines, knurls and springs, each standard's sizes in the unit asked for. `sheetMetal` holds
 * the arithmetic of bends in formed sheet. Each domain gives sizes and outlines for any kernel to
 * build from.
 * @beta
 */
export class Engineering {
    public readonly mechanical: EngineeringMechanical;
    public readonly sheetMetal: EngineeringSheetMetal;

    constructor() {
        this.mechanical = new EngineeringMechanical();
        this.sheetMetal = new EngineeringSheetMetal();
    }
}

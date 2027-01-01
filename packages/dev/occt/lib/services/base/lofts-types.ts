import type { BRepOffsetAPI_ThruSections, BitbybitOcctModule, TopoDS_Shape, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { ConverterService } from "./converter.service";
import type { EntitiesService } from "./entities.service";
import type { EnumService } from "./enum.service";
import type { WiresService } from "./wires.service";

export interface LoftServices {
    readonly occ: BitbybitOcctModule;
    readonly enumService: EnumService;
    readonly entitiesService: EntitiesService;
    readonly converterService: ConverterService;
    readonly wiresService: WiresService;
}

export type LoftRead = (maker: BRepOffsetAPI_ThruSections, result: TopoDS_Shape, sections: TopoDS_Wire[]) => void;

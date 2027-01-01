import type { BitbybitOcctModule } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { ConverterService } from "./converter.service";
import type { EdgesService } from "./edges.service";
import type { EntitiesService } from "./entities.service";
import type { EnumService } from "./enum.service";
import type { TransformsService } from "./transforms.service";

export interface TangentServices {
    readonly occ: BitbybitOcctModule;
    readonly enumService: EnumService;
    readonly entitiesService: EntitiesService;
    readonly converterService: ConverterService;
    readonly transformsService: TransformsService;
    readonly edgesService: EdgesService;
}

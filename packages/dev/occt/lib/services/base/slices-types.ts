import type { BitbybitOcctModule, Bnd_Box, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { ConverterService } from "./converter.service";
import type { EnumService } from "./enum.service";
import type { ShapeGettersService } from "./shape-getters";
import type { TransformsService } from "./transforms.service";

export interface SliceServices {
    readonly occ: BitbybitOcctModule;
    readonly enumService: EnumService;
    readonly converterService: ConverterService;
    readonly shapeGettersService: ShapeGettersService;
    readonly transformsService: TransformsService;
}

export interface BoundedShape {
    bbox: Bnd_Box;
    transformedShape: TopoDS_Shape;
}

export interface SlicedExtent {
    minY: number;
    maxY: number;
    centerX: number;
    centerZ: number;
}

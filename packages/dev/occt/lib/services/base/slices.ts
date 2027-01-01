import type { Bnd_Box, TopoDS_Compound, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { checkedNumberList } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import * as Inputs from "../../api/inputs";
import type * as Resolved from "../../api/resolved-inputs";
import { checkedShape } from "./input-checks";
import { withKernelErrorsRead } from "./kernel-refusals";
import { released, releasedOnError } from "./release";
import type { BoundedShape, SlicedExtent, SliceServices } from "./slices-types";

const MOST_SLICES = 100000;
const THINNEST_SLICED = 1e-4;
const SLICE_TOLERANCE = 1e-7;

function tooManySlices(property: string): InputError {
    return new InputError(`\`${property}\` would cut the shape into more than ${MOST_SLICES} slices; use a larger spacing.`, property);
}

function extentOf(bbox: Bnd_Box): SlicedExtent {
    const cornerMin = bbox.CornerMin();
    const cornerMax = bbox.CornerMax();
    const minY = cornerMin.Y();
    const maxY = cornerMax.Y();

    const minX = cornerMin.X();
    const maxX = cornerMax.X();

    const minZ = cornerMin.Z();
    const maxZ = cornerMax.Z();
    cornerMin.delete();
    cornerMax.delete();

    return { minY, maxY, centerX: (minX + maxX) / 2, centerZ: (minZ + maxZ) / 2 };
}

function boundedAlong({ occ, transformsService }: SliceServices, shape: TopoDS_Shape, direction: Inputs.Base.Vector3): BoundedShape {
    const aligned = transformsService.align({
        shape,
        fromOrigin: [0, 0, 0],
        fromDirection: direction,
        toOrigin: [0, 0, 0],
        toDirection: [0, 1, 0],
    });
    const transformedShape = released([aligned], () => occ.BRepBuilderAPI_Copy_Shape(aligned, false));
    const bbox = new occ.Bnd_Box();
    releasedOnError([transformedShape, bbox], () => occ.BRepBndLib.Add(transformedShape, bbox, false));
    return { bbox, transformedShape };
}

function slicesOfSolid({ occ, converterService, transformsService }: SliceServices, solid: TopoDS_Shape, frames: number[], direction: Inputs.Base.Vector3): TopoDS_Shape[] {
    const perFrame = withKernelErrorsRead(occ, () => occ.SliceByFrames(solid, frames, true, SLICE_TOLERANCE));
    const pieces = perFrame.flatMap(slice => occ.ChildrenOf(slice));
    perFrame.forEach(slice => slice.delete());
    const faces = pieces.filter((piece, index) => pieces.findIndex(other => other.IsSame(piece)) === index);
    pieces.filter(piece => !faces.includes(piece)).forEach(piece => piece.delete());
    if (faces.length === 0) {
        return [];
    }
    const compound = converterService.makeCompound({ shapes: faces });
    faces.forEach(face => face.delete());
    const turned = transformsService.align({
        shape: compound,
        fromOrigin: [0, 0, 0],
        fromDirection: [0, 1, 0],
        toOrigin: [0, 0, 0],
        toDirection: direction,
    });
    compound.delete();
    return [turned];
}

function sliceAlong(services: SliceServices, shape: TopoDS_Shape, direction: Inputs.Base.Vector3, levelsBetween: (lowest: number, highest: number) => number[]): TopoDS_Compound {
    const { occ, enumService, converterService, shapeGettersService } = services;
    const { bbox, transformedShape } = boundedAlong(services, checkedShape(shape), direction);
    try {
        if (occ.Bnd_Box_IsThin(bbox, THINNEST_SLICED)) {
            return converterService.makeCompound({ shapes: [] });
        }
        const { minY, maxY, centerX, centerZ } = extentOf(bbox);
        const frames = levelsBetween(minY, maxY).flatMap(level => [centerX, level, centerZ, 0, 1, 0, 1, 0, 0]);
        const isSolid = enumService.getShapeTypeEnum(transformedShape) === Inputs.OCCT.shapeTypeEnum.solid;
        const solids = isSolid ? [transformedShape] : shapeGettersService.getSolids({ shape: transformedShape });
        try {
            if (solids.length === 0) {
                throw new Error("No solids found to slice.");
            }
            const slices: TopoDS_Shape[] = [];
            return released(slices, () => {
                solids.forEach(solid => {
                    slices.push(...slicesOfSolid(services, solid, frames, direction));
                });
                return converterService.makeCompound({ shapes: slices });
            });
        } finally {
            if (!isSolid) {
                solids.forEach(solid => solid.delete());
            }
        }
    } finally {
        bbox.delete();
        transformedShape.delete();
    }
}

export function sliced(services: SliceServices, inputs: Resolved.OCCT.SliceDto<TopoDS_Shape>): TopoDS_Compound {
    if (!(inputs.step > 0)) {
        throw new Error("Step needs to be positive.");
    }
    return sliceAlong(services, inputs.shape, inputs.direction, (lowest, highest) => {
        const levels: number[] = [];
        if ((highest - lowest) / inputs.step > MOST_SLICES) {
            throw tooManySlices("step");
        }
        for (let level = lowest; level < highest; level += inputs.step) {
            if (levels.length === MOST_SLICES) {
                throw tooManySlices("step");
            }
            levels.push(level);
        }
        return levels;
    });
}

export function slicedInStepPattern(services: SliceServices, inputs: Resolved.OCCT.SliceInStepPatternDto<TopoDS_Shape>): TopoDS_Compound {
    if (checkedNumberList(inputs.steps, "steps").reduce((sum, step) => sum + step, 0) <= 0) {
        throw new Error("Steps must add up to more than 0, or the slices never move along the shape.");
    }
    return sliceAlong(services, inputs.shape, inputs.direction, (lowest, highest) => {
        const levels: number[] = [];
        let index = 0;
        for (let level = lowest; level < highest; level += inputs.steps[index]!) {
            if (levels.length === MOST_SLICES) {
                throw tooManySlices("steps");
            }
            levels.push(level);
            index = inputs.steps[index + 1] === undefined ? 0 : index + 1;
        }
        return levels;
    });
}

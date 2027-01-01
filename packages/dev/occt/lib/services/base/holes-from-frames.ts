import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import * as Inputs from "../../api/inputs";
import type { Base } from "../../api/inputs";
import type * as Models from "../../api/models";
import type { OccHelper } from "../../occ-helper";
import { spanOf } from "./extrude-reach";
import type { Span } from "./extrude-until-types";
import type { HoleMouth, HoleSizes, HolesFromFrames, HoleStart, ProfilePoint } from "./holes-from-frames-types";
import { kernelObjects, released, releasedOnError } from "./release";
import { holdsSolid } from "./solid-results";
import { facesOfType } from "./surface-types";

const LEAST_SHARE_ABOVE = 1e-6;
const CLEARANCE_SHARE_OF_SIZE = 0.1;
const RISE_SHARE_OF_RADIUS = 0.5;
const CLEAR_SHARE_OF_RADIUS = 0.5;
const LEAST_SIZE = 1e-6;
const MIDDLE_FROM = 0.25;
const MIDDLE_TO = 0.75;

function mouthRadiusOf({ diameter, counterboreDiameter, countersinkDiameter }: HoleSizes): number {
    return Math.max(diameter, counterboreDiameter, countersinkDiameter) / 2;
}

function mouthDepthOf({ diameter, counterboreDepth, countersinkDiameter, countersinkAngle }: HoleSizes): number {
    return countersinkDiameter > 0 ? (countersinkDiameter - diameter) / 2 / Math.tan(countersinkAngle / 2) : counterboreDepth;
}

function checkedSizes(sizes: HoleSizes): void {
    const small = (["diameter", "depth"] as const).find(key => sizes[key] > 0 && sizes[key] <= LEAST_SIZE);
    if (small !== undefined) {
        throw new InputError(`\`${small}\` is ${sizes[small]}, too small to drill: give more than ${LEAST_SIZE}.`, small);
    }
}

export function checkedMouth<T extends HoleSizes>(sizes: T): T {
    const wide = (["counterboreDiameter", "countersinkDiameter"] as const).find((key: keyof HoleMouth) => sizes[key] > 0);
    if (wide === undefined) {
        return sizes;
    }
    if (sizes[wide] <= sizes.diameter) {
        throw new InputError(`\`${wide}\` is ${sizes[wide]}, no wider than the hole of diameter ${sizes.diameter}: make it wider, or drill plain holes.`, wide);
    }
    if (sizes.depth > 0 && mouthDepthOf(sizes) >= sizes.depth) {
        throw new InputError(`\`depth\` is ${sizes.depth}, and the ${wide === "counterboreDiameter" ? "counterbore" : "countersink"} alone goes ${mouthDepthOf(sizes)} deep: make the hole deeper than its mouth.`, "depth");
    }
    return sizes;
}

function profileOf(sizes: HoleSizes, { rise, bottom }: HoleStart): ProfilePoint[] {
    const radius = sizes.diameter / 2;
    const mouthRadius = mouthRadiusOf(sizes);
    const mouthDepth = mouthDepthOf(sizes);
    const isSunk = sizes.countersinkDiameter > 0;
    return [
        [0, -rise],
        [mouthRadius, -rise],
        ...(isSunk && rise > 0 ? [[mouthRadius, 0] as const] : []),
        ...(isSunk ? [[radius, mouthDepth] as const] : []),
        ...(sizes.counterboreDiameter > 0 ? [[mouthRadius, mouthDepth] as const, [radius, mouthDepth] as const] : []),
        [radius, bottom],
        [0, sizes.tipAngle > 0 && sizes.depth > 0 ? bottom + radius / Math.tan(sizes.tipAngle / 2) : bottom],
    ];
}

function toolAt(och: OccHelper, frame: Base.Frame, profile: readonly ProfilePoint[]): TopoDS_Shape {
    const { own, releaseAll } = kernelObjects();
    try {
        const points = profile.map(([radius, below]) => och.base.frame.pointToWorld({ frame, point: [radius, 0, -below] }));
        const face = own(och.facesService.createPolygonFace({ points }));
        const axis = own(och.entitiesService.gpAx1(frame.origin, frame.normal));
        const revolved = own(new och.occ.BRepPrimAPI_MakeRevol(face, axis));
        return och.converterService.getActualTypeOfShape(own(revolved.Shape()));
    } finally {
        releaseAll();
    }
}

function startOf({ least, most, size }: Span, sizes: HoleSizes): HoleStart {
    const isClearAbove = most <= LEAST_SHARE_ABOVE * size;
    const through = Math.max(-least, mouthDepthOf(sizes)) + CLEARANCE_SHARE_OF_SIZE * size;
    return {
        rise: isClearAbove ? RISE_SHARE_OF_RADIUS * mouthRadiusOf(sizes) : 0,
        bottom: sizes.depth > 0 ? Math.min(sizes.depth, through) : through,
    };
}

function partClearOfWallsAndEnds({ diameter }: HoleSizes, { bottom }: HoleStart): ProfilePoint[] {
    const [from, to, radius] = [bottom * MIDDLE_FROM, bottom * MIDDLE_TO, CLEAR_SHARE_OF_RADIUS * diameter / 2];
    return [[0, from], [radius, from], [radius, to], [0, to]];
}

function mayOnlyTouch(och: OccHelper, tool: TopoDS_Shape, ofShape: Models.OCCT.ShapeHistory, ofTool: Models.OCCT.ShapeHistory): boolean {
    const left = ofTool.faces.flatMap((became, index) => became.length > 0 ? [index] : []);
    if (left.length === 0) {
        return ofShape.faces.some(became => became.length > 1);
    }
    const flat = new Set(facesOfType(och.occ, tool, Inputs.OCCT.surfaceTypeEnum.plane));
    return left.every(index => flat.has(index));
}

function onlyTouches(och: OccHelper, shape: TopoDS_Shape, tool: TopoDS_Shape, ofShape: Models.OCCT.ShapeHistory, ofTool: Models.OCCT.ShapeHistory): boolean {
    if (!mayOnlyTouch(och, tool, ofShape, ofTool)) {
        return false;
    }
    const common = och.booleansService.intersection({ shapes: [shape, tool], keepEdges: true });
    return released(common, () => !common.some(each => holdsSolid(och.occ, each)));
}

export function holesFromFrames(och: OccHelper, { shape, frames, ...sizes }: HolesFromFrames): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
    checkedSizes(sizes);
    const starts = frames.map(frame => startOf(spanOf(och, shape, frame), sizes));
    const cut = (tools: readonly TopoDS_Shape[]): Models.OCCT.ShapeWithHistories<TopoDS_Shape> => och.booleansService.differenceWithHistory({ shape, shapes: [...tools], keepEdges: true, strategy: Inputs.OCCT.booleanStrategyEnum.allAtOnce });
    const { own, releaseAll } = kernelObjects();
    try {
        const tools = frames.map((frame, index) => own(toolAt(och, frame, profileOf(sizes, starts[index]!))));
        const drilled = cut(tools);
        const idle = releasedOnError([drilled.shape], () => new Set(tools.flatMap((tool, index) => onlyTouches(och, shape, tool, drilled.histories[0]!, drilled.histories[index + 1]!) ? [index] : [])));
        if (idle.size === 0) {
            return drilled;
        }
        own(drilled.shape);
        return cut(tools.map((tool, index) => idle.has(index) ? own(toolAt(och, frames[index]!, partClearOfWallsAndEnds(sizes, starts[index]!))) : tool));
    } finally {
        releaseAll();
    }
}

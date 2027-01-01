import type { BRepOffsetAPI_ThruSections, EmbindEnumValue, TopoDS_Edge, TopoDS_Shape, TopoDS_Wire } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { checkedWhole } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/input-checks";
import * as Inputs from "../../api/inputs";
import type * as Resolved from "../../api/resolved-inputs";
import { occtFailure } from "../../kernel-failures";
import { checkedShapes } from "./input-checks";
import { withKernelFailure } from "./kernel-refusals";
import { linesUpByCorners } from "./lined-up-loops";
import type { LoftRead, LoftServices } from "./lofts-types";
import { kernelObjects } from "./release";
import type { KernelObjects } from "./release-types";
import { isBrokenResult } from "./solid-results";

const MOST_LOFT_DEGREE = 25;
const LEAST_PERIODIC_SECTIONS = 3;
const LOFT_TOLERANCE = 1e-6;

function checkSections({ enumService }: LoftServices, sections: readonly (TopoDS_Wire | TopoDS_Edge)[], taken: string): void {
    const kinds = checkedShapes(sections).map(section => enumService.getShapeTypeEnum(section));
    const faulty = kinds.findIndex(kind => kind !== Inputs.OCCT.shapeTypeEnum.wire && kind !== Inputs.OCCT.shapeTypeEnum.edge);
    if (faulty !== -1) {
        throw new InputError(`\`shapes\` holds a ${kinds[faulty]!} at position ${faulty}, and a loft runs only through ${taken}.`, "shapes");
    }
}

function sectionWireOf({ occ, enumService, entitiesService }: LoftServices, section: TopoDS_Wire | TopoDS_Edge, own: KernelObjects["own"]): TopoDS_Wire {
    return enumService.getShapeTypeEnum(section) === Inputs.OCCT.shapeTypeEnum.edge ? own(entitiesService.bRepBuilderAPIMakeWire(own(occ.CastToEdge(section)))) : section;
}

function sectionCopiesOf(services: LoftServices, sections: readonly (TopoDS_Wire | TopoDS_Edge)[], own: KernelObjects["own"]): TopoDS_Wire[] {
    const { occ, converterService } = services;
    const together = own(converterService.makeCompound({ shapes: sections.map(section => sectionWireOf(services, section, own)) }));
    const copied = own(occ.BRepBuilderAPI_Copy_Shape(together, false));
    return occ.ChildrenOf(copied).map(child => own(occ.CastToWire(own(child))));
}

function loftedBy({ occ, converterService }: LoftServices, pipe: BRepOffsetAPI_ThruSections, makeSolid: boolean, sections: TopoDS_Wire[], own: KernelObjects["own"], linesUp: boolean, read?: LoftRead): TopoDS_Shape {
    const edgeCounts = new Set(sections.map(section => occ.CountSubShapes(section, occ.TopAbs_ShapeEnum.EDGE, true)));
    pipe.CheckCompatibility(edgeCounts.size > 1 || (linesUp && !linesUpByCorners(occ, sections)));
    withKernelFailure(occ, () => pipe.Build(), () => occtFailure("occt.loft.failed"));
    if (!pipe.IsDone()) {
        throw occtFailure("occt.loft.failed");
    }
    const pipeShape = own(pipe.Shape());
    if (isBrokenResult(occ, pipeShape, makeSolid)) {
        throw occtFailure("occt.loft.failed");
    }
    read?.(pipe, pipeShape, sections);
    return converterService.getActualTypeOfShape(pipeShape);
}

export function loftedAdvanced(services: LoftServices, inputs: Resolved.OCCT.LoftAdvancedDto<TopoDS_Wire | TopoDS_Edge>, read?: LoftRead): TopoDS_Shape {
    const { occ, entitiesService, wiresService } = services;
    checkSections(services, inputs.shapes, "wires and edges");
    if (inputs.periodic && !inputs.closed) {
        throw new Error("Cant construct periodic non closed loft.");
    }
    const sections = inputs.shapes.length + (inputs.startVertex ? 1 : 0) + (inputs.endVertex ? 1 : 0);
    if (sections < 2) {
        throw new InputError(`A loft needs at least two sections, counting a start or end point, and got ${sections}.`, "shapes");
    }
    if (inputs.shapes.length === 0) {
        throw new InputError("A loft needs at least one wire or edge among its sections; a start or end point can only begin or end it.", "shapes");
    }
    if (inputs.periodic && inputs.shapes.length < LEAST_PERIODIC_SECTIONS) {
        throw new InputError(`A periodic loft runs a closed curve through its sections, which needs at least three, and got ${inputs.shapes.length}.`, "shapes");
    }
    const maxUDegree = checkedWhole(inputs.maxUDegree, "maxUDegree", 0, MOST_LOFT_DEGREE);
    const { own, releaseAll } = kernelObjects();
    try {
        const pipe = own(new occ.BRepOffsetAPI_ThruSections(inputs.makeSolid, inputs.straight, inputs.tolerance));
        if (inputs.startVertex) {
            pipe.AddVertex(own(entitiesService.makeVertex(inputs.startVertex)));
        }
        const sections = inputs.periodic ? inputs.shapes.map(section => sectionWireOf(services, section, own)) : sectionCopiesOf(services, inputs.shapes, own);
        if (inputs.periodic) {
            const pointsOnCrvs = sections.map(section => wiresService.divideWireByParamsToPoints({ shape: section, nrOfDivisions: inputs.nrPeriodicSections, removeStartPoint: false, removeEndPoint: false }));
            for (let i = 0; i <= inputs.nrPeriodicSections; i++) {
                const ptsForPerpWire = pointsOnCrvs.map(p => p[i]!);
                pipe.AddWire(own(wiresService.interpolatePoints({ points: ptsForPerpWire, tolerance: inputs.tolerance, periodic: true })));
            }
        } else {
            (inputs.closed ? [...sections, sections[0]!] : sections).forEach(section => pipe.AddWire(section));
        }
        if (inputs.endVertex) {
            pipe.AddVertex(own(entitiesService.makeVertex(inputs.endVertex)));
        }
        if (inputs.useSmoothing) {
            pipe.SetSmoothing(inputs.useSmoothing);
        }
        if (maxUDegree > 0) {
            pipe.SetMaxDegree(maxUDegree);
        }
        let parType: EmbindEnumValue | undefined = undefined;
        if (inputs.parType === Inputs.OCCT.approxParametrizationTypeEnum.approxChordLength) {
            parType = occ.Approx_ParametrizationType.ChordLength;
        } else if (inputs.parType === Inputs.OCCT.approxParametrizationTypeEnum.approxCentripetal) {
            parType = occ.Approx_ParametrizationType.Centripetal;
        } else if (inputs.parType === Inputs.OCCT.approxParametrizationTypeEnum.approxIsoParametric) {
            parType = occ.Approx_ParametrizationType.IsoParametric;
        }
        if (parType) {
            pipe.SetParType(parType);
        }
        return loftedBy(services, pipe, inputs.makeSolid, sections, own, false, read);
    } finally {
        releaseAll();
    }
}

export function lofted(services: LoftServices, inputs: Resolved.OCCT.LoftDto<TopoDS_Wire | TopoDS_Edge>, linesUp: boolean, read?: LoftRead): TopoDS_Shape {
    const { occ } = services;
    checkSections(services, inputs.shapes, "wires, edges and faces");
    if (inputs.shapes.length < 2) {
        throw new InputError(`A loft needs at least two sections, and got ${inputs.shapes.length}.`, "shapes");
    }
    const { own, releaseAll } = kernelObjects();
    try {
        const pipe = own(new occ.BRepOffsetAPI_ThruSections(inputs.makeSolid, false, LOFT_TOLERANCE));
        const sections = sectionCopiesOf(services, inputs.shapes, own);
        sections.forEach(section => pipe.AddWire(section));
        return loftedBy(services, pipe, inputs.makeSolid, sections, own, linesUp, read);
    } finally {
        releaseAll();
    }
}

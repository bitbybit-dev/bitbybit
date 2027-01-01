import type { BitbybitBool_Strategy, BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import * as Inputs from "../../api/inputs";
import type * as Resolved from "../../api/resolved-inputs";
import type * as Models from "../../api/models";
import { historyFromKernel } from "./history";
import { InputError } from "@bitbybit-dev/base";
import { occtFailure } from "../../kernel-failures";
import { checkedShape, checkedShapes } from "./input-checks";

const KEPT_NOT_VALID_ALERT = "BitbybitBool_AlertInvalidResultKept";

const keptNotValid = new WeakSet<TopoDS_Shape>();

export function isKeptNotValid(shape: TopoDS_Shape): boolean {
    return keptNotValid.has(shape);
}

export function keepsTheMark(parts: readonly TopoDS_Shape[], whole: TopoDS_Shape): void {
    if (parts.some(isKeptNotValid)) {
        keptNotValid.add(whole);
    }
}

interface KernelBooleanResult {
    shape: TopoDS_Shape | null;
    errorAlerts: string;
}

export class BooleansService {

    constructor(
        private readonly occ: BitbybitOcctModule,
    ) { }

    intersection(inputs: Resolved.OCCT.IntersectionDto<TopoDS_Shape>): TopoDS_Shape[] {
        if (inputs.shapes.length < 2) {
            throw (new Error("Intersection requires 2 or more shapes to be given"));
        }

        checkedShapes(inputs.shapes);
        const intersectShape = inputs.shapes[0]!;
        const intersectionResults: TopoDS_Shape[] = [];

        for (let i = 1; i < inputs.shapes.length; i++) {
            let intersectionResult: TopoDS_Shape;
            try {
                const result = this.occ.BooleanCommon([intersectShape], [inputs.shapes[i]!], !inputs.keepEdges, 0);
                intersectionResult = this.taggedBy(result, this.resultOf(result));
            } catch (failure) {
                intersectionResults.forEach(r => r.delete());
                throw failure;
            }
            if (this.hasContent(intersectionResult)) {
                intersectionResults.push(intersectionResult);
            } else {
                intersectionResult.delete();
            }
        }
        return intersectionResults;
    }

    intersectionWithHistory(inputs: Resolved.OCCT.IntersectionDto<TopoDS_Shape>): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
        if (inputs.shapes.length < 2) {
            throw new InputError(`An intersection needs at least two shapes, and got ${inputs.shapes.length}.`, "shapes");
        }
        checkedShapes(inputs.shapes);
        const result = this.occ.BooleanCommonEachWithHistory(inputs.shapes[0]!, inputs.shapes.slice(1), !inputs.keepEdges, 0);
        return { shape: this.taggedBy(result, this.resultOf(result)), histories: result.histories.map(historyFromKernel) };
    }

    difference(inputs: Resolved.OCCT.DifferenceDto<TopoDS_Shape>): TopoDS_Shape {
        checkedShape(inputs.shape);
        if (inputs.shapes.length === 0) {
            throw new InputError("`shapes` is empty, so there is nothing to subtract from `shape`.", "shapes");
        }
        checkedShapes(inputs.shapes);
        const result = this.occ.BooleanCut([inputs.shape], inputs.shapes, !inputs.keepEdges, 0, this.strategyOf(inputs.strategy));
        return this.taggedBy(result, this.loneSolidOf(this.resultOf(result)));
    }

    private loneSolidOf(shape: TopoDS_Shape): TopoDS_Shape {
        let current: TopoDS_Shape = shape.clone();
        while (current.ShapeType() === this.occ.TopAbs_ShapeEnum.COMPOUND) {
            const children = new this.occ.TopoDS_Iterator(current);
            const only = children.More() ? children.Value() : undefined;
            if (only !== undefined) {
                children.Next();
            }
            const isAlone = only !== undefined && !children.More();
            children.delete();
            current.delete();
            if (!isAlone) {
                only?.delete();
                return shape;
            }
            current = only;
        }
        if (current.ShapeType() !== this.occ.TopAbs_ShapeEnum.SOLID) {
            current.delete();
            return shape;
        }
        shape.delete();
        return current;
    }

    union(inputs: Resolved.OCCT.UnionDto<TopoDS_Shape>): TopoDS_Shape {
        if (inputs.shapes.length === 0) {
            throw new InputError("`shapes` is empty, so there is nothing to join.", "shapes");
        }
        checkedShapes(inputs.shapes);
        const result = this.occ.BooleanFuse(inputs.shapes, !inputs.keepEdges, 0, this.strategyOf(inputs.strategy));
        return this.taggedBy(result, this.resultOf(result));
    }

    private strategyOf(strategy: Inputs.OCCT.booleanStrategyEnum): BitbybitBool_Strategy {
        switch (strategy) {
            case Inputs.OCCT.booleanStrategyEnum.inGroups:
                return this.occ.BitbybitBool_Strategy.InGroups;
            case Inputs.OCCT.booleanStrategyEnum.allAtOnce:
                return this.occ.BitbybitBool_Strategy.AllAtOnce;
            default:
                return this.occ.BitbybitBool_Strategy.OneAfterAnother;
        }
    }

    unionWithHistory(inputs: Resolved.OCCT.UnionDto<TopoDS_Shape>): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
        if (inputs.shapes.length === 0) {
            throw new InputError("`shapes` is empty, so there is nothing to join.", "shapes");
        }
        checkedShapes(inputs.shapes);
        const result = this.occ.BooleanFuseWithHistory(inputs.shapes, !inputs.keepEdges, 0, this.strategyOf(inputs.strategy));
        return { shape: this.taggedBy(result, this.resultOf(result)), histories: result.histories.map(historyFromKernel) };
    }

    differenceWithHistory(inputs: Resolved.OCCT.DifferenceDto<TopoDS_Shape>): Models.OCCT.ShapeWithHistories<TopoDS_Shape> {
        checkedShape(inputs.shape);
        if (inputs.shapes.length === 0) {
            throw new InputError("`shapes` is empty, so there is nothing to subtract from `shape`.", "shapes");
        }
        checkedShapes(inputs.shapes);
        const result = this.occ.BooleanCutWithHistory([inputs.shape], inputs.shapes, !inputs.keepEdges, 0, this.strategyOf(inputs.strategy));
        return { shape: this.taggedBy(result, this.loneSolidOf(this.resultOf(result))), histories: result.histories.map(historyFromKernel) };
    }

    private taggedBy(result: KernelBooleanResult, shape: TopoDS_Shape): TopoDS_Shape {
        if (result.errorAlerts.split(" ").includes(KEPT_NOT_VALID_ALERT)) {
            keptNotValid.add(shape);
        }
        return shape;
    }

    private resultOf(result: KernelBooleanResult): TopoDS_Shape {
        if (result.shape === null) {
            const alerts = result.errorAlerts.split(" ");
            if (alerts.includes("BitbybitBool_AlertFaceWithoutSurface")) {
                throw occtFailure("occt.boolean.tessellated");
            }
            if (alerts.includes("BitbybitBool_AlertInconsistentResult")) {
                throw occtFailure("occt.boolean.inconsistent");
            }
            throw alerts.includes("BOPAlgo_AlertBOPNotAllowed") ? occtFailure("occt.boolean.mixedDimensions") : occtFailure("occt.boolean.failed");
        }
        return result.shape;
    }

    private hasContent(shape: TopoDS_Shape): boolean {
        const children = new this.occ.TopoDS_Iterator(shape);
        const found = children.More();
        children.delete();
        return found;
    }

}

import type { ProfileSpec } from "../../build/build-types";
import { requireTurn } from "../../build/checks";
import { requireMaterial } from "../../build/materials";
import type { IfcTransaction } from "../../model/transaction";
import * as Inputs from "../inputs";
import type * as Resolved from "../resolved-inputs";
import { oneOf } from "./service-support";

export function profileOf(resolved: Resolved.IFC.AddColumnDto<unknown> | Resolved.IFC.AddBeamDto<unknown> | Resolved.IFC.AddMemberDto<unknown>): ProfileSpec {
    switch (oneOf(resolved.profile, Inputs.IFC.profileKindEnum, "profile")) {
        case Inputs.IFC.profileKindEnum.circle:
            return { kind: Inputs.IFC.profileKindEnum.circle, radius: resolved.radius };
        case Inputs.IFC.profileKindEnum.iShape:
            return {
                kind: Inputs.IFC.profileKindEnum.iShape,
                width: resolved.width,
                depth: resolved.depth,
                webThickness: resolved.webThickness,
                flangeThickness: resolved.flangeThickness,
            };
        default:
            return { kind: Inputs.IFC.profileKindEnum.rectangle, width: resolved.width, depth: resolved.depth };
    }
}

export function memberMaterial(tx: IfcTransaction, name: string | undefined): number | undefined {
    return name === undefined ? undefined : requireMaterial(tx, name);
}

export function finiteRotation(rotation: number): void {
    requireTurn(rotation, "rotation");
}

import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { pointer } from "./problems";
import type { DesignPlan, DesignRun } from "./state";
import { bodyKey, cageKey } from "./state";
import { cageOf, cageOutcome, isCageFeature } from "./subd-features";
import { thickenedCage } from "./subd-thicken";
import type { CageSource } from "./subd-types";

type Thicken = Models.OCCT.DesignSubdThickenFeature;

/** By id, each feature of a document that makes a cage, and where it sits. */
export function cageFeaturesOf(document: Models.OCCT.DesignPartDocument): Map<string, CageSource> {
    return new Map(document.features.flatMap((feature, index): [string, CageSource][] => isCageFeature(feature) ? [[feature.id, { feature, path: pointer("/features", index) }]] : []));
}

/** The cage feature `id` makes, every expression in it resolved, worked out once a build whether or not the feature was made. */
export function resolvedCage(id: string, run: DesignRun): Inputs.Base.SubdCage {
    const known = run.cageValues.get(id);
    if (known !== undefined) {
        return known;
    }
    const { feature, path } = run.cageFeatures.get(id)!;
    const cage = feature.type === "subd" ? cageOf(feature, path, run) : thickenedCage(feature, resolvedCage(feature.source, run), path, run);
    run.cageValues.set(id, cage);
    return cage;
}

/** The feature whose own cage `id` derives its faces from, following each feature's source back: the cage to edit to shape them. */
export function editedCageOf(id: string, run: DesignRun): string {
    const source = run.cageFeatures.get(id)?.feature;
    return source?.type === "subdThicken" ? editedCageOf(source.source, run) : id;
}

function listedOf(feature: Thicken, run: DesignRun): Models.OCCT.DesignBuiltCage {
    return { id: feature.id, cage: resolvedCage(feature.id, run) };
}

/** Makes a body of the smooth surface of a cage thickened into a closed one, or joins it to the body the feature names. */
export function thickenPlan(feature: Thicken, path: string, run: DesignRun): DesignPlan {
    const reads = [cageKey(feature.source), ...(feature.body === undefined ? [] : [bodyKey(feature.body)])];
    return { reads, make: () => cageOutcome(feature, listedOf(feature, run), path, run), listing: () => ({ cage: listedOf(feature, run) }) };
}

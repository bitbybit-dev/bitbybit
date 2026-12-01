import { isRecord } from "@bitbybit-dev/base";
import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import type { DesignOutcome } from "./cache";
import { stableJson } from "./cache";
import { sha256 } from "./digest";
import { bodyOf, contextOf, faceCount, ownerOf } from "./helpers";
import type { FaceNames } from "./names";
import { nameOf } from "./names";
import { cleanedUpOnError, DesignPending, DesignProblem, pointer } from "./problems";
import { resolveEdges, resolveFaces } from "./references";
import type { DesignPlan, DesignRun } from "./state";
import { bodyKey } from "./state";
import { ownValue } from "./structure";
import { hasOnlyKey, numberOf } from "./values";
import { release } from "../base/release";

function bodiesReadBy(value: unknown, path: string, run: DesignRun): string[] {
    if (hasOnlyKey(value, "body") && typeof value["body"] === "string") {
        return [value["body"]];
    }
    if (hasOnlyKey(value, "faces") && isRecord(value["faces"]) && typeof value["faces"]["of"] === "string") {
        return [ownerOf(value["faces"]["of"], pointer(path, "faces", "of"), run)];
    }
    if (hasOnlyKey(value, "edges") && isRecord(value["edges"]) && Array.isArray(value["edges"]["between"])) {
        const first: unknown = value["edges"]["between"][0];
        return isRecord(first) && typeof first["of"] === "string" ? [ownerOf(first["of"], pointer(path, "edges", "between", 0, "of"), run)] : [];
    }
    if (Array.isArray(value)) {
        return value.flatMap((inner, index) => bodiesReadBy(inner, pointer(path, index), run));
    }
    return isRecord(value) ? Object.entries(value).flatMap(([key, inner]) => bodiesReadBy(inner, pointer(path, key), run)) : [];
}

function inputsOf(value: unknown, path: string, run: DesignRun, cloned: TopoDS_Shape[]): unknown {
    if (hasOnlyKey(value, "body") && typeof value["body"] === "string") {
        const clone = bodyOf(value["body"], run).shape.clone();
        cloned.push(clone);
        return clone;
    }
    if (hasOnlyKey(value, "expr")) {
        return numberOf(value["expr"], run.parameters, pointer(path, "expr"));
    }
    if (hasOnlyKey(value, "faces")) {
        const reference = value["faces"] as Models.OCCT.DesignFaceReference;
        const owner = bodyOf(ownerOf(reference.of, pointer(path, "faces", "of"), run), run);
        return resolveFaces(reference, contextOf(owner, run), pointer(path, "faces"));
    }
    if (hasOnlyKey(value, "edges")) {
        const reference = value["edges"] as Models.OCCT.DesignEdgeReference;
        const owner = bodyOf(ownerOf(reference.between[0].of, pointer(path, "edges", "between", 0, "of"), run), run);
        return resolveEdges(reference, contextOf(owner, run), pointer(path, "edges"));
    }
    if (Array.isArray(value)) {
        return value.map((inner, index) => inputsOf(inner, pointer(path, index), run, cloned));
    }
    return isRecord(value) ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, inputsOf(inner, pointer(path, key), run, cloned)])) : value;
}

/**
 * A script feature: its code is the asset it names, checked against the SHA-256 the document records,
 * and part of its hash, with the bodies its params read. The kernel runs no code, so making it stops
 * the feature as pending, with the inputs the caller runs the script on.
 */
export function scriptPlan(feature: Models.OCCT.DesignScriptFeature, path: string, run: DesignRun): DesignPlan {
    const given = ownValue(run.assets, feature.script);
    if (given === undefined) {
        throw new DesignProblem(pointer(path, "script"), `the build was given no code for the asset "${feature.script}"`);
    }
    const bytes = typeof given === "string" ? new TextEncoder().encode(given) : given instanceof Uint8Array ? given : new Uint8Array(given);
    const asset = run.declaredAssets.find(declared => declared.id === feature.script)!;
    const digest = sha256(bytes);
    if (asset.sha256 !== undefined && asset.sha256 !== digest) {
        throw new DesignProblem(pointer(path, "script"), `the code given for "${feature.script}" has the SHA-256 ${digest}, not the ${asset.sha256} the document records`);
    }
    const params = feature.params ?? {};
    return {
        reads: [...new Set(bodiesReadBy(params, pointer(path, "params"), run))].map(bodyKey),
        salt: `${digest} ${stableJson(asset)}`,
        make: () => {
            const cloned: TopoDS_Shape[] = [];
            const inputs = cleanedUpOnError(() => inputsOf(params, pointer(path, "params"), run, cloned), () => cloned.forEach(release)) as Record<string, unknown>;
            throw new DesignPending({ id: feature.id, path, script: feature.script, inputs });
        },
    };
}

/**
 * The outcome the caller supplied for a feature, on a new handle of its shape: the face names it gives,
 * or names made of the roles a script gave the faces, each a role of the feature, every other face
 * `face`.
 */
export function suppliedOutcome(feature: Models.OCCT.DesignFeature, supplied: Models.OCCT.DesignSuppliedOutcome<TopoDS_Shape>, path: string, run: DesignRun): DesignOutcome {
    const faces = faceCount(supplied.shape, run);
    const sheet = supplied.sheet === undefined || !run.sheetOutcomes.has(feature.id) ? {} : { sheet: { record: supplied.sheet } };
    if (supplied.names !== undefined) {
        if (supplied.names.length !== faces) {
            throw new DesignProblem(path, `the outcome supplied for it names ${supplied.names.length} faces, but its shape has ${faces}`);
        }
        return { kind: "body", shape: supplied.shape.clone(), names: supplied.names.map(list => [...list].sort()), ...sheet };
    }
    const names: FaceNames = Array.from({ length: faces }, () => []);
    Object.entries(supplied.roles ?? {}).forEach(([role, indexes]) => indexes.forEach(index => {
        if (!Number.isInteger(index) || index < 0 || index >= faces) {
            throw new DesignProblem(path, `its script gave the role "${role}" to face ${index}, but its shape has ${faces} faces`);
        }
        names[index]!.push(nameOf(feature.id, role));
    }));
    return { kind: "body", shape: supplied.shape.clone(), names: names.map(list => (list.length === 0 ? [nameOf(feature.id, "face")] : [...new Set(list)].sort())), ...sheet };
}

import { isRecord } from "@bitbybit-dev/base";
import type * as Models from "../../api/models";
import { CORNER_EDGES, EDGE_MIDDLE, SHEET_SETTINGS, entriesOf } from "./sheet-features";
import { isSheetStart } from "./sheet-kinds";
import { hasOnlyKey } from "./values";
import type { SheetChangeFeature, SheetCodeWriting, SheetFeature } from "./sheet-types";
import type { DesignSheetTrace } from "./state";
import { ROTATIONS_ABOUT, SHEET_ENUMS } from "./typescript-export.constants";

const UNNAMED_METHODS = new Set(["tab", "roundCorners"]);
const LISTS_OF_ENTRIES = new Set(["bendTable", "profile"]);

function bodiesIn(value: unknown): string[] {
    if (Array.isArray(value)) {
        return value.flatMap(bodiesIn);
    }
    if (!isRecord(value)) {
        return [];
    }
    return hasOnlyKey(value, "body") && typeof value["body"] === "string" ? [value["body"]] : Object.values(value).flatMap(bodiesIn);
}

function bodiesRead(feature: Models.OCCT.DesignFeature): string[] {
    const own = "body" in feature && typeof feature.body === "string" ? [feature.body] : [];
    const tools = feature.type === "boolean" ? feature.tools : [];
    const params = feature.type === "operation" ? bodiesIn(feature.params) : [];
    return [...own, ...tools, ...params];
}

/**
 * Writes the sheet features of a document as `occt.fabrication.sheetMetal` calls, keeping account of
 * which bodies are held as sheet metal parts, so the features that take a shape are handed the part's
 * shape.
 */
export class SheetCodeWriter {
    private readonly parts = new Set<string>();

    constructor(private readonly writing: SheetCodeWriting, private readonly document: Models.OCCT.DesignPartDocument) {}

    /** Whether the body's variable holds a sheet metal part. */
    isSheet(body: string): boolean {
        return this.parts.has(body);
    }

    /** The code of the body's shape: the part's shape for a sheet body, the variable otherwise. */
    shapeOf(body: string): string {
        const variable = this.writing.variable(body);
        return this.parts.has(body) ? `${variable}.shape` : variable;
    }

    /** Hands each sheet body a feature that is not a sheet feature reads on as its shape. */
    unwrapped(feature: Models.OCCT.DesignFeature): void {
        bodiesRead(feature).filter(body => this.parts.has(body)).forEach(body => {
            const name = this.writing.fresh(body, "Shape");
            this.writing.line(`let ${name} = ${this.writing.variable(body)}.shape;`);
            this.writing.named(body, name);
            this.parts.delete(body);
        });
    }

    /** Writes a transform, or a mirror that keeps no original, of a sheet body as the part moved with its record. */
    moved(feature: Models.OCCT.DesignTransformFeature | Models.OCCT.DesignMirrorFeature): void {
        const part = this.writing.variable(feature.body);
        const code = this.writing.code;
        if (feature.type === "mirror") {
            this.writing.line(`${part} = await occt.fabrication.sheetMetal.transform({ part: ${part}, transformation: bitbybit.transforms.stretchDirFromCenter({ center: ${code(feature.plane.origin)}, direction: ${code(feature.plane.normal)}, scale: -1 }) });`);
            return;
        }
        const pivot = feature.pivot === undefined ? "[0, 0, 0]" : code(feature.pivot);
        const matrices = [
            ...(feature.rotate ?? []).flatMap((angle, axis) => angle === 0 ? [] : [`...bitbybit.transforms.${ROTATIONS_ABOUT[axis]!}({ center: ${pivot}, angle: ${code(angle)} })`]),
            ...(feature.translate === undefined ? [] : [`...bitbybit.transforms.translationXYZ({ translation: ${code(feature.translate)} })`]),
        ];
        if (matrices.length > 0) {
            this.writing.line(`${part} = await occt.fabrication.sheetMetal.transform({ part: ${part}, transformation: [${matrices.join(", ")}] });`);
        }
    }

    /** Writes a sheet feature as the call its build made, with the faces and edges it took by index. */
    write(feature: SheetFeature, call: DesignSheetTrace): void {
        const fields = [...this.shapeFields(feature, call), ...this.valueFields(feature, call), ...(UNNAMED_METHODS.has(call.method) ? [] : [`name: ${JSON.stringify(feature.id)}`])];
        const made = `await occt.fabrication.sheetMetal.${call.method}({ ${fields.join(", ")} })`;
        if (isSheetStart(feature.type)) {
            const name = this.writing.fresh(feature.id);
            this.writing.named(feature.id, name);
            this.parts.add(feature.id);
            this.writing.line(`let ${name} = ${made};`);
            return;
        }
        this.writing.line(`${this.writing.variable((feature as SheetChangeFeature).body)} = ${made};`);
        if (feature.type === "sheetJoin") {
            this.parts.delete(feature.to.body);
        }
    }

    private shapeFields(feature: SheetFeature, call: DesignSheetTrace): string[] {
        const { variable, outline } = this.writing;
        switch (feature.type) {
            case "sheetPlate":
                return [`face: ${variable(feature.profile)}`];
            case "sheetContour":
                return [`profile: ${outline(feature.profile)}`];
            case "sheetLoft":
                return [`first: ${outline(feature.profiles[0])}`, `second: ${outline(feature.profiles[1])}`];
            case "sheetSweep":
                return [`profile: ${outline(feature.profile)}`, `path: ${outline(feature.path)}`];
            default:
                return this.pickedFields(feature, call);
        }
    }

    private pickedFields(feature: SheetChangeFeature, call: DesignSheetTrace): string[] {
        const part = this.writing.variable(feature.body);
        const second = feature.type === "sheetJoin" ? this.writing.variable(feature.to.body) : part;
        const on = (key: string): string => key.startsWith("second") ? second : part;
        const face = (key: string, index: number): string => `${key}: await occt.shapes.face.getFace({ shape: ${on(key)}.shape, index: ${index} })`;
        const edge = (key: string, index: number): string => `await occt.shapes.edge.getEdge({ shape: ${on(key)}.shape, index: ${index} })`;
        const parts = feature.type === "sheetJoin" ? [`first: ${part}`, `second: ${second}`] : [`part: ${part}`];
        const faces = Object.entries(call.faces).map(([key, index]) => face(key, index));
        const edges = Object.entries(call.edges).filter(([key]) => feature.type !== "sheetRoundCorners" || key !== CORNER_EDGES).map(([key, picked]) => `${key}: ${typeof picked === "number" ? edge(key, picked) : `[${picked.map(index => edge(key, index)).join(", ")}]`}`);
        return [...parts, ...faces, ...edges, ...this.sketchFields(feature, call)];
    }

    private sketchFields(feature: SheetFeature, call: DesignSheetTrace): string[] {
        const { variable, outline } = this.writing;
        const wires = (sketch: string): string => `await occt.shapes.wire.getWires({ shape: ${variable(sketch)} })`;
        switch (feature.type) {
            case "sheetFlange":
                return feature.outline === undefined ? [] : [`outline: ${outline(feature.outline)}`];
            case "sheetTab":
                return [`tab: ${call.profileShift === undefined ? variable(feature.profile) : `await occt.transforms.translate({ shape: ${variable(feature.profile)}, translation: ${JSON.stringify(call.profileShift)} })`}`];
            case "sheetCut":
                return [`profiles: ${wires(feature.profile)}`];
            case "sheetForm":
                return feature.profile === undefined ? [] : [`curves: ${wires(feature.profile)}`];
            default:
                return [];
        }
    }

    private valueFields(feature: SheetFeature, call: DesignSheetTrace): string[] {
        const own = entriesOf(feature);
        const gauge = entriesOf(call.gauge === undefined ? undefined : this.document.materials?.[call.gauge]?.sheet);
        const inherited = entriesOf(this.document.sheet);
        return Object.entries(call.inputs).map(([key, value]) => {
            if ((key === "from" || key === "to") && "line" in feature && feature.line !== undefined) {
                return `${key}: ${this.writing.code(feature.line[key === "from" ? 0 : 1])}`;
            }
            if (key === "across") {
                return `${key}: ${JSON.stringify(value)}`;
            }
            if (key === "at" && feature.type === "sheetRoundCorners") {
                return `${key}: ${this.cornersCode(feature, call)}`;
            }
            const inheritable = isSheetStart(feature.type) && SHEET_SETTINGS.includes(key);
            const source = own[key] ?? (inheritable ? gauge[key] ?? inherited[key] : undefined);
            return `${key}: ${this.valueCode(call.method, key, source ?? value)}`;
        });
    }

    private cornersCode(feature: Models.OCCT.DesignSheetRoundCornersFeature, call: DesignSheetTrace): string {
        const corners = feature.corners ?? [];
        const traced = call.edges[CORNER_EDGES];
        const edges = Array.isArray(traced) ? traced : [];
        const shape = `${this.writing.variable(feature.body)}.shape`;
        const written = corners.map((corner, index) => {
            if (Array.isArray(corner)) {
                return this.writing.code(corner);
            }
            const edge = edges[corners.slice(0, index).filter(earlier => !Array.isArray(earlier)).length];
            return `await occt.shapes.edge.pointOnEdgeAtParam({ shape: await occt.shapes.edge.getEdge({ shape: ${shape}, index: ${edge} }), param: ${EDGE_MIDDLE} })`;
        });
        return `[${written.join(", ")}]`;
    }

    private valueCode(method: string, key: string, value: unknown): string {
        const enumName = SHEET_ENUMS.get(`${method}.${key}`) ?? SHEET_ENUMS.get(`*.${key}`);
        if (typeof value === "string" && enumName !== undefined) {
            return `Bit.Inputs.OCCT.${enumName}.${value}`;
        }
        if (Array.isArray(value) && LISTS_OF_ENTRIES.has(key)) {
            return `[${value.map(entry => `{ ${Object.entries(isRecord(entry) ? entry : {}).filter(([, inner]) => inner !== undefined).map(([inner, innerValue]) => `${inner}: ${this.valueCode(method, inner, innerValue)}`).join(", ")} }`).join(", ")}]`;
        }
        return typeof value === "boolean" ? String(value) : this.writing.code(value);
    }
}

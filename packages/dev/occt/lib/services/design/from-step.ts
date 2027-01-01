import type { Handle_TDocStd_Document, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import type * as Models from "../../api/models";
import { MAX_OCCURRENCES } from "./assembly";
import { release } from "../base/release";
import { sha256 } from "./digest";
import { FaceLookup } from "./face-lookup";
import { isKernelTrap } from "./problems";
import { readKernelException } from "../../kernel-exception";
import { importedDocuments, scaledMatrix } from "./import-documents";
import { mostCommon } from "./import-looks";
import type { Definition, ImportContext, ImportSource, Node, Placement, Rgba, StepImportOptions, StepStructure } from "./import-types";

const TRANSLATOR_NAME = /^Open CASCADE STEP translator\b/;
const NOTHING_TO_IMPORT = "The STEP file holds no shape to make a design document of.";

function utf8(text: string): Uint8Array {
    return new TextEncoder().encode(text);
}

function given(name: string | undefined): string {
    const trimmed = (name ?? "").trim();
    return TRANSLATOR_NAME.test(trimmed) ? "" : trimmed;
}

function structureOf(nodes: readonly Node[], scale: number): StepStructure {
    const byId = new Map<string, Node>();
    nodes.forEach(node => {
        if (!byId.has(node.id)) {
            byId.set(node.id, node);
        }
    });
    const definitions = new Map<string, Definition>();
    const define = (label: string, name: string, assembly: boolean): Definition => {
        let definition = definitions.get(label);
        if (definition === undefined) {
            definition = { label, name, assembly, placements: [] };
            definitions.set(label, definition);
        }
        return definition;
    };
    const roots: Placement[] = [];
    const placed = new Set<string>();
    const subShapes = new Map<string, Node[]>();
    const subShapeSeen = new Set<string>();
    const shownColours = new Map<string, Rgba>();
    nodes.forEach(node => {
        if (node.isSubShape) {
            if (!subShapeSeen.has(node.id) && node.colorRgba !== undefined) {
                subShapeSeen.add(node.id);
                const owner = node.id.slice(0, node.id.lastIndexOf(":"));
                const held = subShapes.get(owner);
                if (held === undefined) {
                    subShapes.set(owner, [node]);
                } else {
                    held.push(node);
                }
            }
            return;
        }
        const shown = node.definitionId ?? node.id;
        if (node.colorRgba !== undefined && !shownColours.has(shown)) {
            shownColours.set(shown, { hasColor: true, ...node.colorRgba });
        }
        if (node.parentId === undefined) {
            define(node.id, given(node.name), node.isAssembly);
            roots.push({ label: node.id, name: given(node.name), definition: node.id, matrix: scaledMatrix(node.transform, scale), visible: node.visible });
            return;
        }
        const parent = byId.get(node.parentId);
        const container = parent?.isInstance === true ? parent.definitionId : parent?.id;
        if (!node.isInstance || node.definitionId === undefined || container === undefined || placed.has(`${container} ${node.id}`)) {
            return;
        }
        placed.add(`${container} ${node.id}`);
        define(node.definitionId, given(node.definitionName ?? node.name), node.refersToAssembly === true);
        definitions.get(container)?.placements.push({ label: node.id, name: given(node.name), definition: node.definitionId, matrix: scaledMatrix(node.transform, scale), visible: node.visible });
    });
    return { definitions, roots, subShapes, shownColours };
}

class StepSource implements ImportSource {
    readonly placementColoursFaces = false;

    constructor(
        private readonly document: Handle_TDocStd_Document,
        private readonly subShapes: ReadonlyMap<string, Node[]>,
        private readonly shownColours: ReadonlyMap<string, Rgba>,
        private readonly context: ImportContext,
    ) {}

    shapeOf(definition: Definition): TopoDS_Shape {
        return this.context.occt.assembly.query.getShapeFromLabel({ document: this.document, label: definition.label });
    }

    partColour(definition: Definition): Rgba | undefined {
        return this.colourAt(definition.label);
    }

    placementColour(placement: Placement): Rgba | undefined {
        return this.colourAt(placement.label);
    }

    edgeColour(definition: Definition): Rgba | undefined {
        const subShapeColours = (this.subShapes.get(definition.label) ?? []).flatMap(node => node.colorRgba === undefined ? [] : [{ hasColor: true, ...node.colorRgba }]);
        return this.partColour(definition) ?? mostCommon(subShapeColours) ?? this.shownColours.get(definition.label);
    }

    faceColours(definition: Definition, shape: TopoDS_Shape): Map<number, Rgba> {
        const coloured = new Map<number, Rgba>();
        const subShapes = this.subShapes.get(definition.label) ?? [];
        if (subShapes.length === 0) {
            return coloured;
        }
        const occt = this.context.occt;
        const faces = occt.shapes.face.getFaces({ shape });
        try {
            const lookup = new FaceLookup(faces, this.context.occ);
            const located = subShapes.map(node => {
                const subShape = occt.assembly.query.getShapeFromLabel({ document: this.document, label: node.id });
                const subFaces = subShape.IsNull() ? [] : occt.shapes.face.getFaces({ shape: subShape });
                const indexes = subFaces.flatMap(subFace => {
                    const found = lookup.positionsOf(subFace);
                    release(subFace);
                    return found;
                });
                release(subShape);
                const colour = occt.assembly.query.getLabelColor({ document: this.document, label: node.id });
                return { indexes, colour };
            });
            located.filter(entry => entry.colour.hasColor).sort((a, b) => b.indexes.length - a.indexes.length).forEach(entry => entry.indexes.forEach(index => coloured.set(index, entry.colour)));
        } finally {
            faces.forEach(release);
        }
        return coloured;
    }

    unbuilt(_definition: Definition, error: unknown): void {
        throw error;
    }

    notes(): string[] {
        return [];
    }

    nothingToImport(): InputError {
        return new InputError(NOTHING_TO_IMPORT, "step");
    }

    private colourAt(label: string): Rgba | undefined {
        const colour = this.context.occt.assembly.query.getLabelColor({ document: this.document, label });
        return colour.hasColor ? colour : undefined;
    }
}

function placementsIn(document: Handle_TDocStd_Document, context: ImportContext, limit: number): number {
    const query = context.occt.assembly.query;
    const counted = new Map<string, number>();
    const count = (label: string): number => {
        const known = counted.get(label);
        if (known !== undefined) {
            return known;
        }
        const info = query.getLabelInfo({ document, label });
        const total = !info.isAssembly ? 0 : (info.children ?? []).reduce((sum, child) => {
            const placed = query.getLabelInfo({ document, label: child }).refLabel;
            return Math.min(limit + 1, sum + 1 + (placed === undefined ? 0 : count(placed)));
        }, 0);
        counted.set(label, total);
        return total;
    };
    return query.getDocumentParts({ document }).filter(part => part.isFree).reduce((sum, part) => Math.min(limit + 1, sum + Math.max(1, count(part.label))), 0);
}

function stepDocument(bytes: Uint8Array, context: ImportContext): Handle_TDocStd_Document {
    try {
        return context.occt.assembly.manager.loadStepToDoc({ stepData: bytes });
    } catch (error) {
        if (isKernelTrap(error)) {
            throw error;
        }
        const read = readKernelException(context.occ, error);
        throw new InputError(`The file could not be read as STEP${read instanceof Error ? ` (${read.message})` : ""}.`, "step");
    }
}

export function documentsFromStep(step: string | Uint8Array | ArrayBuffer, options: StepImportOptions, context: ImportContext): Models.OCCT.DesignFromStep {
    const bytes = typeof step === "string" ? utf8(step) : step instanceof Uint8Array ? step : new Uint8Array(step);
    if (bytes.length === 0) {
        throw new InputError("The STEP file is empty.", "step");
    }
    const digest = sha256(bytes);
    const document = stepDocument(bytes, context);
    try {
        const limit = options.maxOccurrences ?? MAX_OCCURRENCES;
        if (placementsIn(document, context, limit) > limit) {
            throw new InputError(`The STEP file places more than ${limit.toLocaleString("en")} parts, more than a design builds; split it into smaller files.`, "step");
        }
        const scale = options.scale ?? 1;
        const { definitions, roots, subShapes, shownColours } = structureOf(context.occt.assembly.query.getAssemblyHierarchy({ document }).nodes, scale);
        const idSeed = `${options.unit === undefined || scale === 1 ? "" : `${options.unit} `}${digest} ${options.seed}`;
        return importedDocuments(
            new StepSource(document, subShapes, shownColours, context),
            { definitions, roots },
            { name: options.name, unnamed: "step", idSeed, folder: options.folder, assetPrefix: "step", unit: options.unit, scale },
            context,
        );
    } finally {
        document.delete();
    }
}

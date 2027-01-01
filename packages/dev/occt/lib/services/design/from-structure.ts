import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { InputError } from "@bitbybit-dev/base";
import { IDENTITY_MATRIX } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/matrices.constants";
import type * as Models from "../../api/models";
import { release, released } from "../base/release";
import { MAX_OCCURRENCES } from "./assembly";
import { sha256 } from "./digest";
import { facePositions } from "./face-lookup";
import { importedDocuments, scaledMatrix } from "./import-documents";
import { checkedParameters } from "./import-parameters";
import { listed } from "./import-looks";
import type { Definition, GivenLook, GivenParameters, ImportSource, Matrix, Placement, Rgba, Structure, StructureContent, StructureImportContext, StructureImportOptions, StructureTree } from "./import-types";
import { MeasuredShape } from "./measured-shape";
import { cleanedUpOnError, nothing, unlessTrapped } from "./problems";
import { rgbaOf } from "./export-structure";
import { rebuiltBody } from "./rebuild";
import type { HistoryStep, RebuildContext, RebuiltFrom, StoredShapes } from "./rebuild-types";
import { checkStructure } from "./structure-check";
import { parameterValues, pointOf } from "./values";
import type { DesignValues } from "./values";

type Part = Models.OCCT.DesignStructurePart;
type PlacementOf = Models.OCCT.DesignStructurePlacement;

const BREP_TEXT = /^\s*(DBRep_DrawableShape\s+)?CASCADE Topology V/;
const HEADER_LENGTH = 64;
const POSITION_START = 12;
const SCALED = "the documents are in another unit than the file, and features are not scaled";
const BAKED = "a mirrored or scaled copy keeps its shape alone";
const NO_SIZE = /(?:^|\s)[-+]?(?:nan|inf|\d+\.#|\d{13})|\de\+?0*(?:1[2-9]|[2-9]\d|[1-9]\d{2,})/i;
const UNBOUNDED = "2e+100";
const UNBOUNDED_END = /(?<=\s)[-+]?2e\+100(?!\S)/g;
const TRIMMED_SURFACE = /^10(?:[ \t]+\S+){4}\s*$/gm;
const NOT_AS_THE_KERNEL_WRITES = /\d\.(?!\d)|[^\d]\.\d|[\d.]e\+?\d|\d(?:nan|inf|x)/i;

function bytesOf(shape: Part["shape"]): Uint8Array {
    return typeof shape === "string" ? new TextEncoder().encode(shape) : shape instanceof Uint8Array ? shape : new Uint8Array(shape);
}

function colourOf(look: GivenLook): Rgba | undefined {
    return look.color === undefined ? undefined : { hasColor: true, ...rgbaOf(look.color, look.opacity ?? 1) };
}

function withoutUnboundedEnds(brepText: string): string {
    return brepText.includes(UNBOUNDED) ? brepText.replace(TRIMMED_SURFACE, ends => ends.replace(UNBOUNDED_END, "0")) : brepText;
}

function refuseWithoutSize(brepText: string): void {
    if (NO_SIZE.test(brepText)) {
        throw new InputError("The shape holds a number that is no size.", "parts");
    }
}

class StepShapes implements StoredShapes {
    private readonly known = new Map<number, MeasuredShape | undefined>();

    constructor(
        private readonly steps: readonly HistoryStep[],
        private readonly last: MeasuredShape,
        private readonly read: (shape: Part["shape"]) => TopoDS_Shape | undefined,
        private readonly context: RebuildContext,
    ) {}

    after(step: number): MeasuredShape | undefined {
        if (step === this.steps.length - 1) {
            return this.last;
        }
        if (!this.known.has(step)) {
            const file = this.steps[step]?.shape;
            const shape = file === undefined ? undefined : this.read(file);
            this.known.set(step, shape === undefined ? undefined : new MeasuredShape(shape, this.context));
        }
        return this.known.get(step);
    }

    releaseAllBut(kept: readonly TopoDS_Shape[]): void {
        [this.last, ...this.known.values()].forEach(measured => measured?.release());
        this.known.forEach(measured => {
            if (measured !== undefined && !kept.includes(measured.shape)) {
                release(measured.shape);
            }
        });
    }
}

class StructureSource implements ImportSource {
    readonly placementColoursFaces = true;

    private readonly unreadable: string[] = [];
    private readonly faulty: string[] = [];
    private readonly unscaled = new Map<string, string>();

    constructor(
        private readonly content: StructureContent,
        private readonly unplaced: readonly string[],
        private readonly parameters: GivenParameters,
        private readonly options: StructureImportOptions,
        private readonly context: StructureImportContext,
    ) {}

    shapeOf(definition: Definition): TopoDS_Shape | undefined {
        const part = this.content.parts.get(definition.label)!;
        const shape = this.readable(part.shape, part.unplaced === true);
        if (shape === undefined) {
            this.unreadable.push(definition.name);
        } else if (!shape.IsNull() && !unlessTrapped(this.context.occ, () => this.context.occ.ShapeIsValid(shape), () => false)) {
            this.faulty.push(definition.name);
        }
        return shape;
    }

    rebuilt(definition: Definition, shape: TopoDS_Shape, coloured: readonly (readonly number[])[]): RebuiltFrom | undefined {
        const { id, history } = this.content.parts.get(definition.label)!;
        if (history === undefined) {
            return undefined;
        }
        if (this.options.scale !== 1) {
            return this.shapeAlone(definition, SCALED);
        }
        const context: RebuildContext = { ...this.context, unit: this.options.unit, parameters: this.parameters };
        const stored = new StepShapes(history.steps, new MeasuredShape(shape, context), file => this.readable(file, false), context);
        const made = cleanedUpOnError(() => rebuiltBody({ history, stored, coloured }, context), () => stored.releaseAllBut([]));
        stored.releaseAllBut(made.made?.starts.map(start => start.shape) ?? []);
        return { part: id, steps: history.steps.length, ...made };
    }

    unrebuilt(definition: Definition): RebuiltFrom | undefined {
        return this.shapeAlone(definition, this.options.scale === 1 ? BAKED : SCALED);
    }

    unbuilt(definition: Definition): void {
        this.unscaled.set(definition.label, definition.name);
    }

    partColour(definition: Definition): Rgba | undefined {
        return colourOf(this.content.parts.get(definition.label)!);
    }

    edgeColour(definition: Definition): Rgba | undefined {
        return colourOf({ color: this.content.parts.get(definition.label)!.edgeColor }) ?? this.partColour(definition);
    }

    faceColours(definition: Definition, shape: TopoDS_Shape): Map<number, Rgba> {
        const faces = this.content.parts.get(definition.label)!.faces ?? [];
        const coloured = new Map<number, Rgba>();
        if (faces.length > 0) {
            const positions = facePositions(shape, this.context);
            faces.forEach(face => {
                const colour = colourOf(face)!;
                face.indexes.forEach(index => positions[index]?.forEach(position => coloured.set(position, colour)));
            });
        }
        return coloured;
    }

    placementColour(placement: Placement): Rgba | undefined {
        return colourOf(this.content.placements.get(placement.label)!);
    }

    notes(): string[] {
        const notes: string[] = [];
        if (this.unreadable.length > 0) {
            notes.push(`${this.unreadable.length === 1 ? "A part was left out, since its shape" : `${this.unreadable.length} parts were left out, since their shapes`} could not be read${listed(this.unreadable)}.`);
        }
        if (this.faulty.length > 0) {
            notes.push(`${this.faulty.length === 1 ? "The shape of a part has faults, so later operations on it" : `The shapes of ${this.faulty.length} parts have faults, so later operations on them`} may fail${listed(this.faulty)}.`);
        }
        if (this.unscaled.size > 0) {
            notes.push(`${this.unscaled.size === 1 ? "A part was left out where it had to be scaled or mirrored, since its shape" : `${this.unscaled.size} parts were left out where they had to be scaled or mirrored, since their shapes`} could not be${listed([...this.unscaled.values()])}.`);
        }
        if (this.unplaced.length > 0) {
            notes.push(`${this.unplaced.length === 1 ? "A part or assembly was left out, since nothing places it" : `${this.unplaced.length} parts and assemblies were left out, since nothing places them`}${listed(this.unplaced)}.`);
        }
        return notes;
    }

    nothingToImport(): InputError {
        return new InputError(this.unreadable.length + this.unscaled.size > 0 ? "None of the file's shapes could be read." : "The file holds no shape to make a design document of.", "parts");
    }

    private shapeAlone(definition: Definition, reason: string): RebuiltFrom | undefined {
        const { id, history } = this.content.parts.get(definition.label)!;
        return history === undefined ? undefined : { part: id, steps: history.steps.length, kept: 0, stops: [{ step: history.steps.length - 1, reason }] };
    }

    private readable(file: Part["shape"], unplaced: boolean): TopoDS_Shape | undefined {
        return unlessTrapped<TopoDS_Shape | undefined>(this.context.occ, () => this.read(file, unplaced), nothing);
    }

    private read(file: Part["shape"], unplaced: boolean): TopoDS_Shape {
        const bytes = bytesOf(file);
        const text = BREP_TEXT.test(new TextDecoder().decode(bytes.subarray(0, HEADER_LENGTH)));
        const shape = text ? this.readText(typeof file === "string" ? file : new TextDecoder().decode(bytes)) : this.readBinary(bytes);
        if (!unplaced) {
            return shape;
        }
        const nowhere = new this.context.occ.TopLoc_Location();
        return released([shape, nowhere], () => shape.Located(nowhere));
    }

    private readText(brepText: string): TopoDS_Shape {
        const sizes = withoutUnboundedEnds(brepText);
        refuseWithoutSize(sizes);
        const shape = this.context.occt.io.loadBrep({ brepData: brepText });
        return NOT_AS_THE_KERNEL_WRITES.test(sizes) ? this.withSizes(shape) : shape;
    }

    private readBinary(bytes: Uint8Array): TopoDS_Shape {
        return this.withSizes(this.context.occt.io.loadBrepBinary({ brepData: bytes }));
    }

    private withSizes(shape: TopoDS_Shape): TopoDS_Shape {
        cleanedUpOnError(() => refuseWithoutSize(withoutUnboundedEnds(this.context.occt.io.saveShapeBrep({ shape }))), () => release(shape));
        return shape;
    }
}

function digestible(part: Part): unknown {
    return { ...part, shape: sha256(bytesOf(part.shape)), history: undefined };
}

function placedAlike({ placements, ...assembly }: Models.OCCT.DesignStructureAssembly): unknown {
    return { ...assembly, placements: placements.map(asPlaced) };
}

function asPlaced(placement: PlacementOf): unknown {
    return { ...placement, origin: undefined };
}

function matrixAt({ matrix, origin }: Pick<PlacementOf, "matrix" | "origin">, values: DesignValues): Matrix | undefined {
    if (origin === undefined) {
        return matrix;
    }
    const [x, y, z] = pointOf(origin, values, "/origin");
    return [...(matrix ?? IDENTITY_MATRIX).slice(0, POSITION_START), x, y, z, 1] as Matrix;
}

function treeOf(structure: Structure, scale: number, values: DesignValues): StructureTree {
    const labels = new Map([...structure.parts.map(({ id }) => [id, `part:${id}`] as const), ...structure.assemblies.map(({ id }) => [id, `assembly:${id}`] as const)]);
    const placed = new Map<string, PlacementOf>();
    const placementsOf = (placements: readonly PlacementOf[], holder: string): Placement[] => placements.map((placement, index) => {
        const label = `${holder}/${index}`;
        placed.set(label, placement);
        return { label, name: (placement.name ?? "").trim(), definition: labels.get(placement.source)!, matrix: scaledMatrix(matrixAt(placement, values), scale), origin: scale === 1 ? placement.origin : undefined, visible: placement.hidden !== true };
    });
    const definitions = new Map<string, Definition>();
    const define = (id: string, name: string | undefined, assembly: boolean, placements: Placement[]): void => {
        const label = labels.get(id)!;
        definitions.set(label, { label, name: (name ?? "").trim(), assembly, placements });
    };
    structure.parts.forEach(({ id, name }) => define(id, name, false, []));
    structure.assemblies.forEach(({ id, name, placements }) => define(id, name, true, placementsOf(placements, `in:${id}`)));
    return {
        tree: { definitions, roots: placementsOf(structure.placements, "top") },
        content: { parts: new Map(structure.parts.map(part => [labels.get(part.id)!, part])), placements: placed },
    };
}

function occurrencesIn(placements: readonly Placement[], definitions: ReadonlyMap<string, Definition>, counted: Map<string, number>): number {
    return placements.reduce((sum, placement) => {
        const definition = definitions.get(placement.definition)!;
        const inner = counted.get(definition.label) ?? occurrencesIn(definition.placements, definitions, counted);
        counted.set(definition.label, inner);
        return Math.min(MAX_OCCURRENCES + 1, sum + 1 + inner);
    }, 0);
}

export function documentsFromStructure(structure: Structure, options: StructureImportOptions, context: StructureImportContext): Models.OCCT.DesignFromStep {
    checkStructure(structure);
    const parameters = checkedParameters(structure.parameters, options);
    const { tree, content } = treeOf(structure, options.scale, parameterValues({ parameters: structure.parameters }, {}));
    const placed = new Map<string, number>();
    if (occurrencesIn(tree.roots, tree.definitions, placed) > MAX_OCCURRENCES) {
        throw new InputError(`The file places more than ${MAX_OCCURRENCES.toLocaleString("en")} parts, more than a design builds; split it into smaller files.`, "placements");
    }
    const digest = sha256(new TextEncoder().encode(JSON.stringify([structure.parts.map(digestible), structure.assemblies.map(placedAlike), structure.placements.map(asPlaced)])));
    const unplaced = [...tree.definitions.values()].filter(({ label }) => !placed.has(label)).map(({ name }) => name);
    return importedDocuments(
        new StructureSource(content, unplaced, parameters, options, context),
        tree,
        { name: options.name, unnamed: "model", idSeed: `${options.unit} ${options.scale} ${digest} ${options.seed}`, folder: options.folder, assetPrefix: "shapes", unit: options.unit, scale: options.scale, parameters },
        context,
    );
}

import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../api/models";
import { InputError } from "@bitbybit-dev/base";
import { release } from "../base/release";
import { followedBy, isRigidMatrix } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/matrices";
import { sha256 } from "./digest";
import { cleanedUp, unlessTrapped } from "./problems";
import { IDENTITY_MATRIX } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/matrices.constants";
import { withParameters } from "./import-parameters";
import { faceOpacity, heldByMost, hexOf, listed, opacityOf, recoloured } from "./import-looks";
import type { Definition, ImportContext, ImportOptions, ImportSource, ImportTree, Look, LookFaces, Matrix, PartPlan, Placement, RebuiltPart, Rgba } from "./import-types";
import type { RebuiltFrom } from "./rebuild-types";

type Component = Models.OCCT.DesignComponent;

const SQUARE_TOLERANCE = 1e-6;
const IDENTITY_TOLERANCE = 1e-12;
const DECIMALS = 1e10;
const HEX = 16;
const IMPORT_FEATURE = "shape";
const PART = "part";
const MEDIA_TYPE = "model/vnd.occt.brep";
const ASSET_DIGITS = 16;
const FILE_DIGITS = 8;
const FILE_BASE_LENGTH = 36;
const ID_LENGTH = 40;
const FIRST_REPEAT = 2;
const UUID_VERSION = "8";
const UUID_VARIANT_MASK = 0x3;
const UUID_VARIANT = 0x8;
const UUID_PIECES = /^(.{8})(.{4}).(.{3})(.)(.{3})(.{12})/;
const SIDE = 4;
const X_COLUMN = 0;
const Z_COLUMN = 2;
const TRANSLATION_COLUMN = 3;
const LAST_ROW = [X_COLUMN, X_COLUMN + 1, Z_COLUMN].map(index => index * SIDE + SIDE - 1);
const CORNER = 15;
const ORDINARY_SCALE = 1e3;

export const LARGEST_NUMBER = 1e15;

function utf8(text: string): Uint8Array {
    return new TextEncoder().encode(text);
}

function tidy(value: number): number {
    const rounded = Math.round(value * DECIMALS) / DECIMALS;
    return Object.is(rounded, -0) ? 0 : rounded;
}

function column(matrix: readonly number[], index: number): number[] {
    return [matrix[index * SIDE]!, matrix[index * SIDE + 1]!, matrix[index * SIDE + 2]!];
}

export function isAffine(matrix: readonly number[]): boolean {
    return LAST_ROW.every(index => Math.abs(matrix[index]!) <= SQUARE_TOLERANCE) && Math.abs(matrix[CORNER]! - 1) <= SQUARE_TOLERANCE;
}

function isRigid(matrix: readonly number[]): boolean {
    return isAffine(matrix) && isRigidMatrix(matrix, SQUARE_TOLERANCE);
}

function largest(values: readonly number[]): number {
    return Math.max(...values.map(Math.abs));
}

function isIdentity(matrix: readonly number[] | undefined): boolean {
    return matrix === undefined || matrix.every((value, index) => Math.abs(value - IDENTITY_MATRIX[index]!) <= IDENTITY_TOLERANCE);
}

function frameOf(matrix: readonly number[]): Models.OCCT.DesignFrame {
    const triple = (values: number[]): Models.OCCT.DesignPoint => [tidy(values[0]!), tidy(values[1]!), tidy(values[2]!)];
    return { origin: triple(column(matrix, TRANSLATION_COLUMN)), normal: triple(column(matrix, Z_COLUMN)), direction: triple(column(matrix, X_COLUMN)) };
}

function standsAt({ matrix, origin }: Pick<Placement, "matrix" | "origin">): Models.OCCT.DesignFrame | undefined {
    if (origin !== undefined) {
        return { ...frameOf(matrix ?? IDENTITY_MATRIX), origin: [...origin] };
    }
    return matrix === undefined || isIdentity(matrix) ? undefined : frameOf(matrix);
}

function uuidOf(text: string): string {
    const [, first, second, third, variantDigit, fourth, last] = UUID_PIECES.exec(sha256(utf8(text)))!;
    const variant = ((parseInt(variantDigit!, HEX) & UUID_VARIANT_MASK) | UUID_VARIANT).toString(HEX);
    return `${first}-${second}-${UUID_VERSION}${third}-${variant}${fourth}-${last}`;
}

function shownNameOf(name: string): string {
    return name.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "").trim();
}

function fileBaseOf(name: string, otherwise: string): string {
    const base = shownNameOf(name);
    const cleaned = base.replace(/[^A-Za-z0-9 _()-]+/g, "-").replace(/-{2,}/g, "-").replace(/^[-\s]+/, "").slice(0, FILE_BASE_LENGTH).replace(/[-\s]+$/, "");
    return cleaned === "" ? otherwise : cleaned;
}

function idOf(name: string, taken: Map<string, number>): string {
    const cleaned = name.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/_{2,}/g, "_").replace(/^_+|_+$/g, "").slice(0, ID_LENGTH);
    const base = cleaned === "" ? "component" : /^[A-Za-z_]/.test(cleaned) ? cleaned : `c_${cleaned}`;
    let id = base;
    let next = taken.get(base) ?? FIRST_REPEAT;
    for (; taken.has(id); next++) {
        id = `${base}_${next}`;
    }
    taken.set(id, FIRST_REPEAT);
    taken.set(base, next);
    return id;
}

function lookOfFaces({ color, opacity }: LookFaces, faces: Models.OCCT.DesignFaceReference): Models.OCCT.DesignFaceAppearance {
    return { faces, color, ...opacity === undefined ? {} : { opacity } };
}

function facesByNumber(look: Look): Models.OCCT.DesignFaceAppearance[] {
    return look.faces.flatMap(group => group.indexes.map(index => [index, group] as const)).sort((a, b) => a[0] - b[0])
        .map(([index, group]) => lookOfFaces(group, { of: IMPORT_FEATURE, role: "face", from: String(index) }));
}

function facesByName(look: Look, part: RebuiltPart): Models.OCCT.DesignFaceAppearance[] {
    return look.faces.flatMap((group, position) => part.coloured[position]!.map(reference => lookOfFaces(group, reference)));
}

export function scaledMatrix(matrix: Matrix | undefined, scale: number): Matrix | undefined {
    return matrix === undefined || scale === 1 ? matrix : matrix.map((value, index) => Math.floor(index / SIDE) === TRANSLATION_COLUMN && index % SIDE < SIDE - 1 ? value * scale : value) as Matrix;
}

class ImportedDocuments {
    private readonly shapes = new Map<string, TopoDS_Shape | null>();
    private readonly looks = new Map<string, Look>();
    private readonly children: TopoDS_Shape[] = [];
    private readonly owned: TopoDS_Shape[] = [];
    private readonly childOfKey = new Map<string, number>();
    private readonly parts = new Map<string, PartPlan>();
    private readonly assemblies = new Map<string, Models.OCCT.DesignAssemblyDocument | null>();
    private readonly empty = new Map<string, string>();
    private readonly emptyAssemblies = new Map<string, string>();
    private readonly rebuilt = new Map<string, RebuiltPart | undefined>();
    private readonly rebuilds = new Map<string, RebuiltFrom>();
    private readonly histories: Models.OCCT.DesignFromStructureHistory[] = [];
    private baked = 0;
    private hidden = 0;
    private colouredAssemblies = 0;

    constructor(
        private readonly source: ImportSource,
        private readonly definitions: ReadonlyMap<string, Definition>,
        private readonly options: ImportOptions,
        private readonly context: ImportContext,
    ) {}

    rootOf(roots: Placement[], fileName: string): string {
        const only = roots.length === 1 ? roots[0]! : undefined;
        if (only !== undefined && isIdentity(only.matrix) && only.origin === undefined && (only.visible || this.standsForItself(only))) {
            const definition = this.definitions.get(only.definition)!;
            if (definition.name === "") {
                definition.name = fileName;
            }
            const colour = this.ownColour(only);
            if (definition.assembly && colour !== undefined) {
                this.colouredAssemblies++;
            }
            const id = definition.assembly ? this.assemblyOf(definition) : this.partOf(definition, colour, undefined);
            if (id === undefined) {
                throw this.source.nothingToImport();
            }
            return id;
        }
        const id = this.assemblyOf({ label: "file", name: fileName, assembly: true, placements: roots });
        if (id === undefined) {
            throw this.source.nothingToImport();
        }
        return id;
    }

    assemblyDocuments(): Models.OCCT.DesignAssemblyDocument[] {
        return [...this.assemblies.values()].filter((document): document is Models.OCCT.DesignAssemblyDocument => document !== null);
    }

    partDocuments(asset: Models.OCCT.DesignAsset): Models.OCCT.DesignPartDocument[] {
        return [...this.parts.values()].map(plan => {
            const faces = typeof plan.made === "number" ? facesByNumber(plan.look) : facesByName(plan.look, plan.made);
            const appearance: Models.OCCT.DesignAppearance = {
                ...plan.look.color === undefined ? {} : { color: plan.look.color },
                ...plan.look.opacity === undefined ? {} : { opacity: plan.look.opacity },
                ...plan.look.edgeColor === undefined ? {} : { edgeColor: plan.look.edgeColor },
                ...faces.length === 0 ? {} : { faces },
            };
            const { body, children, features } = typeof plan.made === "number" ? { body: IMPORT_FEATURE, children: [{ body: IMPORT_FEATURE, child: plan.made }], features: [] } : plan.made;
            const starts = children.map(({ body: id, child }): Models.OCCT.DesignFeature => ({ id, type: "import", asset: asset.id, format: "brep-binary", child }));
            const part: Models.OCCT.DesignPart = { id: PART, name: plan.name, body, ...Object.keys(appearance).length === 0 ? {} : { appearance } };
            return {
                schemaVersion: 1, kind: "part", id: plan.id, units: { length: this.options.unit ?? "mm" }, up: "z", meta: { name: plan.name },
                features: [...starts, ...structuredClone(features)],
                parts: [part],
                ...starts.length === 0 ? {} : { assets: [asset] },
            };
        });
    }

    get holdsShapes(): boolean {
        return this.children.length > 0;
    }

    historiesKept(): Pick<Models.OCCT.DesignFromStepReport, "histories"> {
        return this.histories.length === 0 ? {} : { histories: this.histories };
    }

    shapesFile(): Uint8Array {
        const compound = this.context.occt.shapes.compound.makeCompound({ shapes: this.children });
        try {
            return this.context.occt.io.saveShapeBrepBinary({ shape: compound, withTriangulation: false });
        } finally {
            release(compound);
        }
    }

    notes(): string[] {
        const notes: string[] = [];
        if (this.baked > 0) {
            notes.push(`${this.baked === 1 ? "A placement that mirrors or scales its part was" : `${this.baked} placements that mirror or scale their parts were`} built into ${this.baked === 1 ? "a part of its own" : "parts of their own"}, since a frame only moves and turns.`);
        }
        if (this.hidden > 0) {
            notes.push(`${this.hidden === 1 ? "A hidden placement is" : `${this.hidden} hidden placements are`} suppressed.`);
        }
        if (this.empty.size > 0) {
            notes.push(`${this.empty.size === 1 ? "A part holds" : `${this.empty.size} parts hold`} no shape and ${this.empty.size === 1 ? "was" : "were"} left out${listed([...this.empty.values()])}.`);
        }
        if (this.emptyAssemblies.size > 0) {
            notes.push(`${this.emptyAssemblies.size === 1 ? "An assembly places" : `${this.emptyAssemblies.size} assemblies place`} nothing and ${this.emptyAssemblies.size === 1 ? "was" : "were"} left out${listed([...this.emptyAssemblies.values()])}.`);
        }
        if (this.colouredAssemblies > 0) {
            notes.push(`The colour ${this.colouredAssemblies === 1 ? "a placed assembly is" : `${this.colouredAssemblies} placed assemblies are`} given is left out; the parts keep their own.`);
        }
        return [...notes, ...this.source.notes()];
    }

    release(): void {
        this.owned.forEach(release);
        this.shapes.forEach(shape => {
            if (shape !== null) {
                release(shape);
            }
        });
    }

    private assemblyOf(definition: Definition): string | undefined {
        const known = this.assemblies.get(definition.label);
        if (known !== undefined) {
            return known?.id;
        }
        const taken = new Map<string, number>();
        const components = definition.placements.flatMap(placement => this.componentsOf(placement, taken));
        if (components.length === 0) {
            this.assemblies.set(definition.label, null);
            this.emptyAssemblies.set(definition.label, definition.name);
            return undefined;
        }
        const document: Models.OCCT.DesignAssemblyDocument = {
            schemaVersion: 1, kind: "assembly", id: uuidOf(`${this.options.idSeed} assembly ${definition.label}`), units: { length: this.options.unit ?? "mm" }, up: "z",
            meta: { name: definition.name === "" ? "Assembly" : definition.name }, components,
        };
        this.assemblies.set(definition.label, document);
        return document.id;
    }

    private componentsOf(placement: Placement, taken: Map<string, number>): Component[] {
        const definition = this.definitions.get(placement.definition)!;
        if (placement.matrix !== undefined && !isRigid(placement.matrix)) {
            return this.bakedComponents(definition, placement, placement.matrix, taken);
        }
        let source: Models.OCCT.DesignComponentSource | undefined;
        if (definition.assembly) {
            if (this.source.placementColour(placement) !== undefined) {
                this.colouredAssemblies++;
            }
            const document = this.assemblyOf(definition);
            source = document === undefined ? undefined : { document };
        } else {
            const document = this.partOf(definition, this.ownColour(placement), undefined);
            source = document === undefined ? undefined : { document, part: PART };
        }
        if (source === undefined) {
            return [];
        }
        return [this.component(placement, source, standsAt(placement), taken)];
    }

    private bakedComponents(definition: Definition, placement: Placement, matrix: Matrix, taken: Map<string, number>): Component[] {
        if (isRigid(matrix)) {
            return this.componentsOf({ ...placement, matrix }, taken);
        }
        if (!definition.assembly) {
            const document = this.partOf(definition, this.ownColour(placement), matrix);
            if (document === undefined) {
                return [];
            }
            this.baked++;
            return [this.component(placement, { document, part: PART }, undefined, taken)];
        }
        if (this.source.placementColour(placement) !== undefined) {
            this.colouredAssemblies++;
        }
        return definition.placements.flatMap(inner => {
            const innerDefinition = this.definitions.get(inner.definition)!;
            const named: Placement = { ...inner, origin: undefined, name: `${placement.name} ${inner.name}`, visible: placement.visible && inner.visible };
            return this.bakedComponents(innerDefinition, named, followedBy(inner.matrix ?? IDENTITY_MATRIX, matrix), taken);
        });
    }

    private component(placement: Placement, source: Models.OCCT.DesignComponentSource, at: Models.OCCT.DesignFrame | undefined, taken: Map<string, number>): Component {
        if (!placement.visible) {
            this.hidden++;
        }
        return {
            id: idOf(placement.name, taken), ...placement.name === "" ? {} : { name: placement.name }, source,
            ...at === undefined ? {} : { at }, ...placement.visible ? {} : { suppressed: true },
        };
    }

    private standsForItself(placement: Placement): boolean {
        return placement.label === placement.definition;
    }

    private ownColour(placement: Placement): Rgba | undefined {
        return this.standsForItself(placement) ? undefined : this.source.placementColour(placement);
    }

    private partOf(definition: Definition, colour: Rgba | undefined, matrix: Matrix | undefined): string | undefined {
        const variant = `${colour === undefined ? "" : `${hexOf(colour)}/${colour.a}`} ${matrix === undefined ? "" : matrix.map(tidy).join(",")}`;
        const key = `${definition.label} ${variant}`;
        const known = this.parts.get(key);
        if (known !== undefined) {
            return known.id;
        }
        const rebuilt = matrix === undefined ? this.rebuiltOf(definition) : undefined;
        const made = rebuilt ?? this.childOf(definition, matrix);
        if (made === undefined) {
            return undefined;
        }
        const look = this.lookOf(definition);
        const name = definition.name === "" ? "Part" : definition.name;
        const plan: PartPlan = {
            id: uuidOf(`${this.options.idSeed} part ${key}`), name, made,
            look: colour === undefined ? look : recoloured(look, colour, this.source.placementColoursFaces),
        };
        this.parts.set(key, plan);
        const rebuild = matrix === undefined ? this.rebuilds.get(definition.label) : this.source.unrebuilt?.(definition);
        if (rebuild !== undefined) {
            const { part, steps, kept, stops, made: { unconstrained = [], unattached = [] } = {} } = rebuild;
            this.histories.push({ part, document: plan.id, steps, kept, stops, ...unconstrained.length === 0 ? {} : { unconstrained }, ...unattached.length === 0 ? {} : { unattached } });
        }
        return plan.id;
    }

    private rebuiltOf(definition: Definition): RebuiltPart | undefined {
        if (!this.rebuilt.has(definition.label)) {
            this.rebuilt.set(definition.label, this.rebuildOf(definition));
        }
        return this.rebuilt.get(definition.label);
    }

    private rebuildOf(definition: Definition): RebuiltPart | undefined {
        const shape = this.source.rebuilt === undefined ? null : this.shapeOf(definition);
        const rebuild = shape === null ? undefined : this.source.rebuilt?.(definition, shape, this.lookOf(definition).faces.map(({ indexes }) => indexes));
        if (rebuild === undefined) {
            return undefined;
        }
        this.rebuilds.set(definition.label, rebuild);
        if (rebuild.made === undefined) {
            return undefined;
        }
        const { starts, ...made } = rebuild.made;
        const children = starts.map(({ body, shape: start }) => {
            this.owned.push(start);
            return { body, child: this.children.push(start) - 1 };
        });
        return { ...made, children };
    }

    private shapeOf(definition: Definition): TopoDS_Shape | null {
        if (!this.shapes.has(definition.label)) {
            this.shapes.set(definition.label, this.scaledShapeOf(definition));
        }
        return this.shapes.get(definition.label)!;
    }

    private scaledShapeOf(definition: Definition): TopoDS_Shape | null {
        const shape = this.source.shapeOf(definition);
        if (shape === undefined) {
            return null;
        }
        if (shape.IsNull() || this.context.occ.CountSubShapes(shape, this.context.occ.TopAbs_ShapeEnum.EDGE, false) === 0) {
            release(shape);
            this.empty.set(definition.label, definition.name);
            return null;
        }
        const factor = this.options.scale;
        return factor === 1 ? shape : cleanedUp(() => this.unlessUnbuilt(definition, () => {
            this.refuseBeyondReach(shape, factor, 0);
            return this.context.occt.transforms.scale({ shape, factor });
        }), () => release(shape));
    }

    private unlessUnbuilt(definition: Definition, build: () => TopoDS_Shape): TopoDS_Shape | null {
        return unlessTrapped<TopoDS_Shape | null>(this.context.occ, build, error => {
            this.source.unbuilt(definition, error);
            return null;
        });
    }

    private refuseBeyondReach(shape: TopoDS_Shape, factor: number, distance: number): void {
        const operations = this.context.occt.operations;
        const size = factor <= ORDINARY_SCALE ? 1 : largest([...operations.boundingBoxMinOfShape({ shape }), ...operations.boundingBoxMaxOfShape({ shape })]);
        if (!(size * factor + distance < LARGEST_NUMBER)) {
            throw new InputError("A scale takes the shape beyond the sizes the kernel works with.");
        }
    }

    private childOf(definition: Definition, matrix: Matrix | undefined): number | undefined {
        const key = `${definition.label} ${matrix === undefined ? "" : matrix.map(tidy).join(",")}`;
        const known = this.childOfKey.get(key);
        if (known !== undefined) {
            return known;
        }
        const shape = this.shapeOf(definition);
        if (shape === null) {
            return undefined;
        }
        if (matrix === undefined) {
            this.children.push(shape);
        } else {
            const baked = this.unlessUnbuilt(definition, () => {
                this.refuseBeyondReach(shape, largest([X_COLUMN, X_COLUMN + 1, Z_COLUMN].flatMap(index => column(matrix, index))), largest(column(matrix, TRANSLATION_COLUMN)));
                return this.context.occt.transforms.transformByMatrix({ shape, transformation: [matrix] });
            });
            if (baked === null) {
                return undefined;
            }
            this.owned.push(baked);
            this.children.push(baked);
        }
        this.childOfKey.set(key, this.children.length - 1);
        return this.children.length - 1;
    }

    private lookOf(definition: Definition): Look {
        const known = this.looks.get(definition.label);
        if (known !== undefined) {
            return known;
        }
        const shape = this.shapeOf(definition);
        const faceCount = shape === null ? 0 : this.context.occ.CountSubShapes(shape, this.context.occ.TopAbs_ShapeEnum.FACE, false);
        const edgesOnly = shape !== null && faceCount === 0;
        const faceColours = shape === null ? new Map<number, Rgba>() : this.source.faceColours(definition, shape);
        const main = edgesOnly ? this.source.edgeColour(definition) : this.source.partColour(definition) ?? heldByMost([...faceColours.values()], faceCount);
        const color = main === undefined ? undefined : hexOf(main);
        const opacity = main === undefined ? undefined : opacityOf(main);
        const groups = new Map<string, LookFaces>();
        faceColours.forEach((colour, index) => {
            const hex = hexOf(colour);
            if (hex !== color || opacityOf(colour) !== opacity) {
                const own = faceOpacity(colour, opacity);
                const group = groups.get(`${hex} ${own}`) ?? { indexes: [], color: hex, ...own === undefined ? {} : { opacity: own } };
                group.indexes.push(index);
                groups.set(`${hex} ${own}`, group);
            }
        });
        const look: Look = { ...color === undefined ? {} : { color }, ...opacity === undefined ? {} : { opacity }, ...edgesOnly && color !== undefined ? { edgeColor: color } : {}, faces: [...groups.values()] };
        this.looks.set(definition.label, look);
        return look;
    }
}

export function importedDocuments(source: ImportSource, tree: ImportTree, options: ImportOptions, context: ImportContext): Models.OCCT.DesignFromStep {
    if (tree.roots.length === 0) {
        throw source.nothingToImport();
    }
    const made = new ImportedDocuments(source, tree.definitions, options, context);
    try {
        const fileBase = fileBaseOf(options.name, options.unnamed);
        const root = made.rootOf(tree.roots, shownNameOf(options.name) || fileBase);
        const data = made.shapesFile();
        const digest = sha256(data);
        const folder = options.folder === "" || options.folder.endsWith("/") ? options.folder : `${options.folder}/`;
        const asset: Models.OCCT.DesignAsset = { id: `${options.assetPrefix}_${digest.slice(0, ASSET_DIGITS)}`, uri: `${folder}${fileBase}-${digest.slice(0, FILE_DIGITS)}.brep`, sha256: digest, mediaType: MEDIA_TYPE };
        const { assemblies, parts } = withParameters(made.assemblyDocuments(), made.partDocuments(asset), options.parameters ?? {});
        const documents: Models.OCCT.DesignDocument[] = [...assemblies, ...parts];
        const ordered = [...documents.filter(entry => entry.id === root), ...documents.filter(entry => entry.id !== root)];
        return {
            root,
            documents: ordered,
            assets: made.holdsShapes ? [{ id: asset.id, uri: asset.uri, sha256: digest, mediaType: MEDIA_TYPE, data }] : [],
            report: { parts: parts.length, assemblies: assemblies.length, components: assemblies.reduce((sum, entry) => sum + entry.components.length, 0), notes: made.notes(), ...made.historiesKept() },
        };
    } finally {
        made.release();
    }
}

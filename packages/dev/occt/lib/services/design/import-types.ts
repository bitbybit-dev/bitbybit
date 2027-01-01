import type { BitbybitOcctModule, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { BaseBitByBit, InputError } from "@bitbybit-dev/base";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import type { OccHelper } from "../../occ-helper";
import type { OCCTService } from "../../occ-service";
import type { DesignCache } from "./cache";
import type { RebuiltBody, RebuiltFrom } from "./rebuild-types";

export type Node = Models.OCCT.AssemblyHierarchyNode;
export type Rgba = Models.OCCT.LabelColorInfo;
export type Matrix = Inputs.Base.TransformMatrix;
export type GivenParameters = NonNullable<Models.OCCT.DesignPartDocument["parameters"]>;

export interface Placement {
    label: string;
    name: string;
    definition: string;
    matrix: Matrix | undefined;
    origin?: Models.OCCT.DesignPoint | undefined;
    visible: boolean;
}

export interface Definition {
    label: string;
    name: string;
    assembly: boolean;
    placements: Placement[];
}

export interface ImportTree {
    definitions: Map<string, Definition>;
    roots: Placement[];
}

export interface StepStructure extends ImportTree {
    subShapes: Map<string, Node[]>;
    shownColours: Map<string, Rgba>;
}

export interface LookFaces {
    indexes: number[];
    color: string;
    opacity?: number;
}

export interface Look {
    color?: string;
    opacity?: number;
    edgeColor?: string;
    faces: LookFaces[];
}

export interface GivenLook {
    color?: string | undefined;
    opacity?: number | undefined;
}

export interface ColourCount {
    colour: Rgba;
    count: number;
}

export interface PlacedStart {
    body: string;
    child: number;
}

export interface RebuiltPart extends Omit<RebuiltBody, "starts"> {
    children: PlacedStart[];
}

export interface PartPlan {
    id: string;
    name: string;
    made: number | RebuiltPart;
    look: Look;
}

export interface ImportContext {
    occt: OCCTService;
    occ: BitbybitOcctModule;
}

export interface StructureImportContext extends ImportContext {
    och: OccHelper;
    base: BaseBitByBit;
    cache: DesignCache;
}

export interface ImportSource {
    shapeOf(definition: Definition): TopoDS_Shape | undefined;
    partColour(definition: Definition): Rgba | undefined;
    edgeColour(definition: Definition): Rgba | undefined;
    faceColours(definition: Definition, shape: TopoDS_Shape): Map<number, Rgba>;
    placementColour(placement: Placement): Rgba | undefined;
    placementColoursFaces: boolean;
    rebuilt?(definition: Definition, shape: TopoDS_Shape, coloured: readonly (readonly number[])[]): RebuiltFrom | undefined;
    unrebuilt?(definition: Definition): RebuiltFrom | undefined;
    unbuilt(definition: Definition, error: unknown): void;
    notes(): string[];
    nothingToImport(): InputError;
}

export interface ImportOptions {
    name: string;
    unnamed: string;
    idSeed: string;
    folder: string;
    assetPrefix: string;
    unit: Inputs.Base.unitOfLengthEnum | undefined;
    scale: number;
    parameters?: GivenParameters;
}

export type ParametersRead = Map<string, readonly string[]>;

export interface DeclaredDocuments {
    assemblies: Models.OCCT.DesignAssemblyDocument[];
    parts: Models.OCCT.DesignPartDocument[];
}

export interface StepImportOptions {
    name: string;
    seed: string;
    folder: string;
    unit?: Inputs.Base.unitOfLengthEnum;
    scale?: number;
    maxOccurrences?: number;
}

export interface StructureContent {
    parts: ReadonlyMap<string, Models.OCCT.DesignStructurePart>;
    placements: ReadonlyMap<string, Models.OCCT.DesignStructurePlacement>;
}

export interface StructureTree {
    tree: ImportTree;
    content: StructureContent;
}

export interface Structure {
    parts: readonly Models.OCCT.DesignStructurePart[];
    assemblies: readonly Models.OCCT.DesignStructureAssembly[];
    placements: readonly Models.OCCT.DesignStructurePlacement[];
    parameters: GivenParameters;
}

export interface StructureImportOptions {
    name: string;
    seed: string;
    folder: string;
    unit: Inputs.Base.unitOfLengthEnum;
    scale: number;
}

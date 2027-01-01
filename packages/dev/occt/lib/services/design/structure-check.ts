import { InputError, isRecord } from "@bitbybit-dev/base";
import type * as Models from "../../api/models";
import { HEX_COLOR } from "./constants";
import { isAffine, LARGEST_NUMBER } from "./import-documents";
import type { GivenLook, Structure } from "./import-types";
import { checkedHistory, isShapeFile } from "./history-check";
import { DesignProblem, sentenceOf } from "./problems";
import { parameterValues, pointOf } from "./values";
import type { DesignValues } from "./values";

const MATRIX_VALUES = 16;
const MAX_LEVELS = 256;
const LARGEST = LARGEST_NUMBER.toExponential().replace("+", "");

type Assembly = Models.OCCT.DesignStructureAssembly;
type Placement = Models.OCCT.DesignStructurePlacement;

function checkedList(list: unknown, property: string, called = `\`${property}\``): void {
    if (!Array.isArray(list)) {
        throw new InputError(`${called} is a list.`, property);
    }
}

function checkedId(entry: unknown, kind: string, property: string): void {
    if (!isRecord(entry) || typeof entry["id"] !== "string") {
        throw new InputError(`Every ${kind} is an object with an \`id\`, a text.`, property);
    }
}

function checkedName(name: unknown, of: string, property: string): void {
    if (name !== undefined && typeof name !== "string") {
        throw new InputError(`The name of ${of} is a text.`, property);
    }
}

function checkedLook(look: GivenLook, of: string, property: string): void {
    if (look.color !== undefined && !(typeof look.color === "string" && HEX_COLOR.test(look.color))) {
        throw new InputError(`The colour of "${of}" is written \`#rrggbb\`, not "${String(look.color)}".`, property);
    }
    if (look.opacity !== undefined && !(Number.isFinite(look.opacity) && look.opacity >= 0 && look.opacity <= 1)) {
        throw new InputError(`The opacity of "${of}" is a number from 0 to 1.`, property);
    }
    if (look.opacity !== undefined && look.color === undefined) {
        throw new InputError(`The opacity of "${of}" needs a colour beside it.`, property);
    }
}

function checkedPart(part: Models.OCCT.DesignStructurePart): void {
    checkedName(part.name, `"${part.id}"`, "parts");
    if (!isShapeFile(part.shape)) {
        throw new InputError(`The shape of "${part.id}" is a BREP file, as text or bytes.`, "parts");
    }
    checkedLook(part, part.id, "parts");
    checkedLook({ color: part.edgeColor }, part.id, "parts");
    const faces: unknown = part.faces ?? [];
    if (!Array.isArray(faces) || !faces.every(isRecord)) {
        throw new InputError(`The faces of "${part.id}" are a list, each entry with a colour and the faces it counts.`, "parts");
    }
    part.faces?.forEach(face => {
        checkedLook(face, part.id, "parts");
        if (typeof face.color !== "string") {
            throw new InputError(`The faces of "${part.id}" are listed with a colour.`, "parts");
        }
        if (!Array.isArray(face.indexes) || !face.indexes.every(index => Number.isInteger(index) && index >= 0)) {
            throw new InputError(`The faces of "${part.id}" are counted in whole numbers from 0.`, "parts");
        }
    });
    if (part.history !== undefined) {
        checkedHistory(part.history, part.id);
    }
}

function checkedPlacement(placement: Placement, known: ReadonlySet<string>, property: string): void {
    if (!isRecord(placement) || typeof placement.source !== "string") {
        throw new InputError("Every placement is an object with a `source`, the id of what it places.", property);
    }
    if (!known.has(placement.source)) {
        throw new InputError(`A placement names "${placement.source}", which is no part or assembly here.`, property);
    }
    checkedName(placement.name, `a placement of "${placement.source}"`, property);
    const matrix = placement.matrix;
    if (matrix !== undefined && !(Array.isArray(matrix) && matrix.length === MATRIX_VALUES && matrix.every(value => typeof value === "number" && Math.abs(value) < LARGEST_NUMBER))) {
        throw new InputError(`The matrix of a placement of "${placement.source}" is 16 numbers below ${LARGEST}, column by column.`, property);
    }
    if (matrix !== undefined && !isAffine(matrix)) {
        throw new InputError(`The matrix of a placement of "${placement.source}" ends its columns with 0, 0, 0 and 1, the last column being where it stands.`, property);
    }
    checkedLook(placement, placement.source, property);
}

function checkedOrigins(placements: readonly Placement[], values: DesignValues, path: string, property: string): void {
    placements.forEach(({ origin }, index) => {
        if (origin !== undefined) {
            const at = `${path}/placements/${index}/origin`;
            asInput(property, () => { checkedPoint(pointOf(origin, values, at), at); });
        }
    });
}

function checkedPoint(point: readonly number[], path: string): void {
    if (point.some(value => Math.abs(value) >= LARGEST_NUMBER)) {
        throw new DesignProblem(path, `each number of a place is below ${LARGEST}`);
    }
}

function asInput<T>(property: string, read: () => T): T {
    try {
        return read();
    } catch (error) {
        throw error instanceof DesignProblem ? new InputError(sentenceOf(error), property) : error;
    }
}

function levelsOf(assembly: Assembly, assemblies: ReadonlyMap<string, Assembly>, levels: Map<string, number>, within: Set<string>): number {
    const known = levels.get(assembly.id);
    if (known !== undefined) {
        return known;
    }
    if (within.has(assembly.id)) {
        throw new InputError(`The assembly "${assembly.id}" places itself through its levels.`, "assemblies");
    }
    if (within.size === MAX_LEVELS) {
        throw new InputError(`The assemblies nest more than ${MAX_LEVELS} levels deep.`, "assemblies");
    }
    within.add(assembly.id);
    const deepest = assembly.placements.reduce((most, placement) => {
        const inner = assemblies.get(placement.source);
        return inner === undefined ? most : Math.max(most, levelsOf(inner, assemblies, levels, within));
    }, 0);
    within.delete(assembly.id);
    levels.set(assembly.id, deepest + 1);
    return deepest + 1;
}

export function checkStructure(structure: Structure): void {
    checkedList(structure.parts, "parts");
    checkedList(structure.assemblies, "assemblies");
    checkedList(structure.placements, "placements");
    structure.parts.forEach(part => checkedId(part, "part", "parts"));
    structure.assemblies.forEach(assembly => checkedId(assembly, "assembly", "assemblies"));
    const known = new Set<string>();
    [...structure.parts, ...structure.assemblies].forEach(({ id }) => {
        if (known.has(id)) {
            throw new InputError(`Two parts or assemblies have the id "${id}".`, "parts");
        }
        known.add(id);
    });
    structure.parts.forEach(checkedPart);
    structure.assemblies.forEach(assembly => {
        checkedName(assembly.name, `"${assembly.id}"`, "assemblies");
        checkedList(assembly.placements, "assemblies", `\`placements\` of "${assembly.id}"`);
        assembly.placements.forEach(placement => checkedPlacement(placement, known, "assemblies"));
    });
    structure.placements.forEach(placement => checkedPlacement(placement, known, "placements"));
    const assemblies = new Map(structure.assemblies.map(assembly => [assembly.id, assembly]));
    const levels = new Map<string, number>();
    const deepest = structure.assemblies.reduce((most, assembly) => Math.max(most, levelsOf(assembly, assemblies, levels, new Set())), 0);
    if (deepest > MAX_LEVELS) {
        throw new InputError(`The assemblies nest more than ${MAX_LEVELS} levels deep.`, "assemblies");
    }
    const values = parameterValues({ parameters: structure.parameters }, {});
    structure.assemblies.forEach(({ placements }, index) => checkedOrigins(placements, values, `/assemblies/${index}`, "assemblies"));
    checkedOrigins(structure.placements, values, "", "placements");
}

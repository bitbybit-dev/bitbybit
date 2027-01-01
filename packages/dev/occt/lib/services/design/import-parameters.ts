import type * as Models from "../../api/models";
import { knownFor, recorderOf } from "./document-check";
import { checkParameters } from "./header-check";
import type { DeclaredDocuments, GivenParameters, ParametersRead, StructureImportOptions } from "./import-types";
import { DesignProblem, pointer } from "./problems";
import { parameterTypeOf, parametersIn, parameterValues } from "./values";

type Assembly = Models.OCCT.DesignAssemblyDocument;
type Part = Models.OCCT.DesignPartDocument;
type Handed = Pick<Models.OCCT.DesignComponentSource, "parameters">;

function isDeclaredText(declared: unknown): boolean {
    return ["text", "choice"].includes(parameterTypeOf(declared));
}

export function checkedParameters(parameters: GivenParameters, { unit, scale }: Pick<StructureImportOptions, "unit" | "scale">): GivenParameters {
    if (scale !== 1) {
        return {};
    }
    const issues: Models.OCCT.DesignIssue[] = [];
    checkParameters({ units: { length: unit }, parameters }, knownFor({}, unit), recorderOf(issues));
    const [issue] = issues;
    if (issue !== undefined) {
        throw new DesignProblem(issue.path, issue.message);
    }
    parameterValues({ parameters }, {}).forEach((value, name) => {
        if (typeof value === "string" && parameters[name] !== undefined && !isDeclaredText(parameters[name])) {
            throw new DesignProblem(pointer("/parameters", name), `"${name}" comes to text, so it says so: { type: "text" }`);
        }
    });
    return parameters;
}

class ReadParameters {
    private readonly derived: ParametersRead = new Map();
    private readonly names: readonly string[];

    constructor(private readonly parameters: GivenParameters) {
        parameterValues({ parameters }, {}, this.derived);
        this.names = Object.keys(parameters);
    }

    readBy(written: unknown): Set<string> {
        const names = new Set(this.names);
        const read = parametersIn(written, names);
        read.forEach(name => this.derived.get(name)?.filter(input => names.has(input)).forEach(input => read.add(input)));
        return read;
    }

    sharedBy(reads: readonly ReadonlySet<string>[]): string[] {
        return this.names.filter(name => !this.derived.has(name) && reads.filter(read => read.has(name)).length > 1);
    }

    declared(read: ReadonlySet<string>): Pick<Part, "parameters"> {
        return read.size === 0 ? {} : { parameters: Object.fromEntries(this.names.filter(name => read.has(name)).map(name => [name, structuredClone(this.parameters[name]!)])) };
    }

    handed(read: ReadonlySet<string>): Handed {
        return read.size === 0 ? {} : { parameters: Object.fromEntries(this.names.filter(name => read.has(name)).map(name => [name, isDeclaredText(this.parameters[name]) ? { expr: name } : name])) };
    }
}

function readBelow(assemblies: readonly Assembly[], reads: ReadonlyMap<string, ReadonlySet<string>>): Map<string, ReadonlySet<string>> {
    const byId = new Map(assemblies.map(assembly => [assembly.id!, assembly]));
    const known = new Map([...reads].filter(([id]) => !byId.has(id)));
    const visit = (id: string): ReadonlySet<string> => {
        const before = known.get(id);
        if (before !== undefined) {
            return before;
        }
        const read = new Set([...reads.get(id)!, ...byId.get(id)!.components.flatMap(({ source }) => [...visit(source.document)])]);
        known.set(id, read);
        return read;
    };
    byId.forEach((_, id) => visit(id));
    return known;
}

export function withParameters(assemblies: readonly Assembly[], parts: readonly Part[], parameters: GivenParameters): DeclaredDocuments {
    const given = new ReadParameters(parameters);
    const reads = new Map([
        ...assemblies.map(({ id, components }) => [id!, given.readBy(components.map(({ at }) => at))] as const),
        ...parts.map(({ id, features }) => [id!, given.readBy(features)] as const),
    ]);
    const shared = new Set(given.sharedBy([...reads.values()]));
    const below = readBelow(assemblies, new Map([...reads].map(([id, read]) => [id, new Set([...read].filter(name => shared.has(name)))])));
    const readIn = (id: string): ReadonlySet<string> => below.get(id)!;
    return {
        assemblies: assemblies.map(({ components, ...assembly }) => ({
            ...assembly, ...given.declared(new Set([...reads.get(assembly.id!)!, ...readIn(assembly.id!)])),
            components: components.map(component => ({ ...component, source: { ...component.source, ...given.handed(readIn(component.source.document)) } })),
        })),
        parts: parts.map(({ features, parts: bodies, assets, ...part }) => ({ ...part, ...given.declared(reads.get(part.id!)!), features, ...bodies === undefined ? {} : { parts: bodies }, ...assets === undefined ? {} : { assets } })),
    };
}

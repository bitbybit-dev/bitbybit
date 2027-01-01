import type { Simulation } from "../api/inputs/simulation-inputs";
import { factsOfBodies, factsOfMeshes } from "./contact-pieces";
import type { ShapeFacts } from "./physics-types";

type LinkShape = Simulation.LinkShape;

export class KnownShapes {
    private readonly modelled = new WeakMap<LinkShape, ShapeFacts>();
    private readonly fromFiles = new Map<string, ShapeFacts>();

    constructor(private readonly files?: Simulation.ShapeFiles) { }

    async arrived(shapes: readonly LinkShape[]): Promise<void> {
        const files = new Set(shapes.flatMap(({ file }) => file ?? []));
        await Promise.all([...files].map(async file => this.files?.arrived(file).catch(() => undefined)));
    }

    of(shape: LinkShape): ShapeFacts | undefined {
        return shape.file === undefined ? this.fromBodies(shape) : this.fromFile(shape, shape.file);
    }

    private fromBodies(shape: LinkShape): ShapeFacts {
        const known = this.modelled.get(shape) ?? factsOfBodies(shape.bodies ?? [], shape);
        this.modelled.set(shape, known);
        return known;
    }

    private fromFile(shape: LinkShape, file: string): ShapeFacts | undefined {
        const key = JSON.stringify(shape);
        const known = this.fromFiles.get(key);
        const meshes = known === undefined ? this.files?.meshesOf(file, shape.part) : undefined;
        const facts = known ?? (meshes === undefined || meshes.length === 0 ? undefined : factsOfMeshes(meshes, shape));
        if (facts !== undefined) {
            this.fromFiles.set(key, facts);
        }
        return facts;
    }
}

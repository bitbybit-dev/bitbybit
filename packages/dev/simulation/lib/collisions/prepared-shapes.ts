import type { Base } from "@bitbybit-dev/base";
import { Changes } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import { bodyMeshes } from "../mechanisms/body-meshes";
import type { PreparedShape } from "./collision-types";
import { SHAPES_KEPT } from "./collisions.constants";

type LinkShape = Simulation.LinkShape;

const { mesh, point, transforms } = base;

const NO_FILES: Simulation.ShapeFiles = { meshesOf: () => undefined, arrived: async () => { await Promise.resolve(); } };

const oneMesh = (meshes: readonly Base.IndexedMesh[], { scale = 1, mirrored = false }: LinkShape): Base.IndexedMesh => {
    const joined = mesh.joinMeshes({ meshes: meshes.map(({ positions, indices }) => ({ positions, indices })) });
    return scale === 1 && !mirrored ? joined : mesh.transformMesh({ mesh: joined, transformation: transforms.scaleXYZ({ scaleXyz: [scale, mirrored ? -scale : scale, scale] }) });
};

const preparedShape = (meshes: readonly Base.IndexedMesh[], shape: LinkShape): PreparedShape | undefined => {
    const prepared = mesh.prepare({ mesh: oneMesh(meshes, shape) });
    const [minX, minY, minZ, maxX, maxY, maxZ] = prepared.boxes;
    if (minX === undefined) {
        return undefined;
    }
    const [low, high] = [[minX, minY!, minZ!], [maxX!, maxY!, maxZ!]] as [Base.Point3, Base.Point3];
    return { mesh: prepared, center: point.averagePoint({ points: [low, high] }), radius: point.distance({ startPoint: low, endPoint: high }) / 2 };
};

const keyOf = ({ file, part, scale, mirrored }: LinkShape): string => JSON.stringify([file, part, scale ?? 1, mirrored ?? false]);

const nextTask = async (): Promise<void> => { await new Promise<void>(resolve => { setTimeout(resolve, 0); }); };

export class PreparedShapes {
    private readonly modelled = new Map<string, PreparedShape | undefined>();
    private readonly fromFiles = new Map<string, PreparedShape | undefined>();
    private readonly arriving = new Map<string, Promise<void>>();
    private readonly changes = new Changes();
    private turns = Promise.resolve();

    constructor(private readonly files: Simulation.ShapeFiles = NO_FILES) { }

    of(shape: LinkShape, known: WeakMap<LinkShape, PreparedShape | undefined>): PreparedShape | undefined {
        if (shape.file !== undefined) {
            return this.fromFile(shape);
        }
        if (!known.has(shape)) {
            known.set(shape, this.fromBodies(shape));
        }
        return known.get(shape);
    }

    isLoading(shape: LinkShape): boolean {
        return this.arriving.has(keyOf(shape));
    }

    read(): void {
        this.changes.read();
    }

    async settled(): Promise<void> {
        await Promise.all(this.arriving.values());
    }

    forgetFailures(): void {
        this.fromFiles.forEach((prepared, key) => {
            if (prepared === undefined) {
                this.fromFiles.delete(key);
            }
        });
    }

    private fromBodies(shape: LinkShape): PreparedShape | undefined {
        const { bodies = [], scale, mirrored } = shape;
        if (bodies.some(({ type }) => type === "mesh")) {
            return preparedShape(bodyMeshes(bodies), shape);
        }
        const key = JSON.stringify([bodies, scale ?? 1, mirrored ?? false]);
        const prepared = this.modelled.has(key) ? this.modelled.get(key) : preparedShape(bodyMeshes(bodies), shape);
        this.modelled.delete(key);
        this.modelled.set(key, prepared);
        const [oldest] = this.modelled.keys();
        if (this.modelled.size > SHAPES_KEPT && oldest !== undefined) {
            this.modelled.delete(oldest);
        }
        return prepared;
    }

    private fromFile(shape: LinkShape): PreparedShape | undefined {
        const key = keyOf(shape);
        if (!this.fromFiles.has(key) && !this.arriving.has(key)) {
            this.arriving.set(key, this.arrive(key, shape));
        }
        return this.fromFiles.get(key);
    }

    private async arrive(key: string, shape: LinkShape): Promise<void> {
        const prepared = await this.prepared(shape).catch(() => undefined);
        this.fromFiles.set(key, prepared);
        this.arriving.delete(key);
        this.changes.tell();
    }

    private async prepared(shape: LinkShape): Promise<PreparedShape | undefined> {
        await this.files.arrived(shape.file!);
        this.turns = this.turns.then(nextTask);
        await this.turns;
        const meshes = this.files.meshesOf(shape.file!, shape.part);
        return meshes === undefined ? undefined : preparedShape(meshes, shape);
    }
}

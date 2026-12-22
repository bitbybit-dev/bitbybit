import type * as Manifold3D from "manifold-3d";
import type { Base } from "@bitbybit-dev/base";
import { loftMesh } from "./recipe-loft";
import { outlineOf, reachedThrough, releaseOutline } from "./recipe-reach";
import { manifoldOfMesh } from "../manifold-of-mesh";
import { mergeOpenEdges } from "../merge-open-edges";
import { copiesNoCoarserThan, noCoarserThan } from "../solid-tolerance";
import type { Built, CutOutline, ProfileRings } from "./recipe-types";
import { degreesOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { asTheRecipeSays, type RootPlacing } from "./recipe-placing";

const UNIT_HEIGHT = 1;
const FULL_TURN = 2 * Math.PI;
const MIN_REVOLVE_SEGMENTS = 3;
const POSITION_PROPERTIES = 3;
const MAX_TOOL_PARTS = 64;

function isHalfSpace(value: Built | undefined): value is Base.RecipeHalfSpaceNode {
    return typeof value === "object" && value !== null && "op" in value;
}

function release(value: Built | undefined): void {
    if (value && !isHalfSpace(value)) {
        try {
            value.delete();
        } catch {
        }
    }
}

function asError(thrown: unknown, subject: string): Error {
    return thrown instanceof Error ? thrown : new Error(`${subject} could not be built: the kernel stopped on an error it did not describe`, { cause: thrown });
}

function rootSubject(root: Base.RecipeRoot, index: number): string {
    return `Recipe node ${root.node}, placed by root ${index},`;
}

function expectNoError(status: Manifold3D.ErrorStatus, root: Base.RecipeRoot, index: number): void {
    if (status !== "NoError") {
        throw new Error(`${rootSubject(root, index)} could not be built: the kernel reports '${status}'`);
    }
}

function requiredInputsOf(node: Base.RecipeNode): readonly number[] {
    switch (node.op) {
        case "extrude":
            return [node.profile];
        case "difference":
            return [node.of, ...node.tools];
        case "transform":
            return [node.of];
        case "voids":
            return [node.host];
        case "compound":
        case "union":
        case "intersection":
            return node.of;
        case "revolve":
            return [node.profile];
        case "loft":
            return node.profiles;
        case "brep":
            return node.fallback === undefined ? [] : [node.fallback];
        default:
            return [];
    }
}

function isClockwise(ring: readonly Manifold3D.Vec2[]): boolean {
    let twiceArea = 0;
    for (let at = 0, previous = ring.length - 1; at < ring.length; previous = at++) {
        twiceArea += ring[previous]![0] * ring[at]![1] - ring[at]![0] * ring[previous]![1];
    }
    return twiceArea < 0;
}

class RecipeExecutor {
    private readonly built: (Built | undefined)[] = [];
    private readonly failed = new Set<number>();

    constructor(
        private readonly wasm: Manifold3D.ManifoldToplevel,
        private readonly recipe: Base.Recipe,
        private readonly circularSegments: number,
        private readonly placing: RootPlacing,
        private readonly emptyWhenFailed: boolean,
    ) {
    }

    run(): Manifold3D.Manifold[] {
        const results: Manifold3D.Manifold[] = [];
        try {
            this.buildNodes();
            this.recipe.roots.forEach((root, index) => {
                results.push(this.failed.has(root.node) ? this.wasm.Manifold.union([]) : this.placed(root, index));
            });
            return results;
        } catch (error) {
            results.forEach(release);
            throw error;
        } finally {
            this.built.forEach(release);
        }
    }

    solidsOf(nodes: readonly number[]): Map<number, Manifold3D.Manifold | undefined> {
        const solids = new Map<number, Manifold3D.Manifold | undefined>();
        try {
            this.buildNodes();
            for (const node of nodes) {
                solids.set(node, this.failed.has(node) ? undefined : this.solid(node).translate([0, 0, 0]));
            }
            return solids;
        } catch (error) {
            solids.forEach(release);
            throw error;
        } finally {
            this.built.forEach(release);
        }
    }

    private buildNodes(): void {
        this.recipe.nodes.forEach((node, index) => {
            if (this.failed.size && requiredInputsOf(node).some((input) => this.failed.has(input))) {
                this.skip(index);
                return;
            }
            try {
                this.built.push(this.build(node, index));
            } catch (thrown) {
                if (!this.emptyWhenFailed) {
                    throw asError(thrown, `Recipe node ${index}`);
                }
                this.skip(index);
            }
        });
    }

    private skip(index: number): void {
        this.built.push(undefined);
        this.failed.add(index);
    }

    private placed(root: Base.RecipeRoot, index: number): Manifold3D.Manifold {
        let placed: Manifold3D.Manifold | undefined;
        try {
            placed = this.solid(root.node).transform(this.placing(root.matrix));
            expectNoError(placed.status(), root, index);
            return noCoarserThan(placed, this.recipe.tolerance);
        } catch (thrown) {
            release(placed);
            if (!this.emptyWhenFailed) {
                throw asError(thrown, rootSubject(root, index));
            }
            return this.wasm.Manifold.union([]);
        }
    }

    private solid(index: number): Manifold3D.Manifold {
        return this.built[index] as Manifold3D.Manifold;
    }

    private ring(range: Base.RecipeRange): Manifold3D.Vec2[] {
        const values = this.recipe.buffers.f64.subarray(range[0], range[0] + range[1]);
        const points: Manifold3D.Vec2[] = [];
        for (let at = 0; at + 1 < values.length; at += 2) {
            points.push([values[at]!, values[at + 1]!]);
        }
        return points;
    }

    private counterClockwiseRing(range: Base.RecipeRange): Manifold3D.Vec2[] {
        const points = this.ring(range);
        return isClockwise(points) ? points.reverse() : points;
    }

    private build(node: Base.RecipeNode, index: number): Built {
        switch (node.op) {
            case "polygon":
                return this.polygon(node);
            case "circle": {
                const circle = this.wasm.CrossSection.circle(node.radius, this.circularSegments);
                try {
                    return circle.translate(node.center);
                } finally {
                    circle.delete();
                }
            }
            case "extrude":
                return this.extrude(node);
            case "halfSpace":
                return node;
            case "difference":
                return this.difference(node);
            case "transform":
                return this.solid(node.of).transform(node.matrix);
            case "voids":
                return this.voids(node);
            case "triangles":
                return this.triangles(node, index);
            case "compound":
            case "union":
                return this.joined(node.of, (solids) => this.wasm.Manifold.union(solids));
            case "intersection":
                return this.joined(node.of, (solids) => this.wasm.Manifold.intersection(solids));
            case "revolve":
                return this.revolve(node, index);
            case "loft":
                return this.loft(node, index);
            case "brep":
                if (node.fallback === undefined) {
                    throw new Error(`Recipe node ${index} describes faces on exact surfaces, which this kernel does not build, and gives no fallback to build instead`);
                }
                return this.solid(node.fallback).translate([0, 0, 0]);
        }
    }

    private joined(nodes: readonly number[], join: (solids: Manifold3D.Manifold[]) => Manifold3D.Manifold): Manifold3D.Manifold {
        const copies = copiesNoCoarserThan(nodes.map((node) => this.solid(node)), this.recipe.tolerance);
        try {
            return join(copies);
        } finally {
            copies.forEach(release);
        }
    }

    private revolve(node: Base.RecipeRevolveNode, index: number): Manifold3D.Manifold {
        const [dx, dy] = node.direction;
        const length = Math.hypot(dx, dy);
        const along: Manifold3D.Vec2 = [dx / length, dy / length];
        const [ox, oy] = node.origin;
        const tolerance = this.recipe.tolerance;
        const inAxisFrame = (across: Manifold3D.Vec2): Manifold3D.CrossSection => (this.built[node.profile] as Manifold3D.CrossSection).transform([
            across[0], along[0], 0, across[1], along[1], 0, -(across[0] * ox + across[1] * oy), -(along[0] * ox + along[1] * oy), 1,
        ]);
        let across: Manifold3D.Vec2 = [along[1], -along[0]];
        let profile = inAxisFrame(across);
        const { min, max } = profile.bounds();
        if (min[0] < -tolerance && max[0] > tolerance) {
            profile.delete();
            throw new Error(`Recipe node ${index} turns a profile that lies on both sides of its axis`);
        }
        if (max[0] <= tolerance) {
            profile.delete();
            across = [-across[0], -across[1]];
            profile = inAxisFrame(across);
        }
        const normal = along[0] * across[1] - along[1] * across[0];
        try {
            const divisions = Math.max(MIN_REVOLVE_SEGMENTS, Math.ceil((this.circularSegments * node.angle) / FULL_TURN));
            const degrees = degreesOf(node.angle);
            const turned = this.wasm.Manifold.revolve(profile, this.wasm.forDivisions(divisions, degrees), degrees);
            try {
                return turned.transform([across[0], across[1], 0, 0, 0, 0, normal, 0, along[0], along[1], 0, 0, ox, oy, 0, 1]);
            } finally {
                turned.delete();
            }
        } finally {
            profile.delete();
        }
    }

    private profileRings(profile: number): ProfileRings {
        const node = this.recipe.nodes[profile]!;
        if (node.op === "circle") {
            const [cx, cy] = node.center;
            return [Array.from({ length: this.circularSegments }, (_, at): Manifold3D.Vec2 => {
                const angle = (FULL_TURN * at) / this.circularSegments;
                return [cx + node.radius * Math.cos(angle), cy + node.radius * Math.sin(angle)];
            })];
        }
        const polygon = node as Base.RecipePolygonNode;
        return [this.counterClockwiseRing(polygon.points), ...polygon.holes.map((hole) => this.counterClockwiseRing(hole).reverse())];
    }

    private loft(node: Base.RecipeLoftNode, index: number): Manifold3D.Manifold {
        const frames = this.recipe.buffers.f64.subarray(node.frames[0], node.frames[0] + node.frames[1]);
        const sections = node.profiles.map((profile) => this.profileRings(profile));
        return manifoldOfMesh(this.wasm, loftMesh(this.wasm, sections, frames, this.recipe.tolerance, `Recipe node ${index}`));
    }

    private polygon(node: Base.RecipePolygonNode): Manifold3D.CrossSection {
        const { CrossSection } = this.wasm;
        const outline = CrossSection.nonZero([this.ring(node.points)]);
        if (node.holes.length === 0) {
            return outline;
        }
        try {
            const holes = CrossSection.nonZero(node.holes.map((hole) => this.counterClockwiseRing(hole)));
            try {
                return outline.subtract(holes);
            } finally {
                holes.delete();
            }
        } finally {
            outline.delete();
        }
    }

    private extrude(node: Base.RecipeExtrudeNode): Manifold3D.Manifold {
        const swept = (this.built[node.profile] as Manifold3D.CrossSection).extrude(UNIT_HEIGHT);
        const [dx, dy, dz] = node.direction;
        const scale = node.depth / Math.hypot(dx, dy, dz);
        try {
            return swept.transform([1, 0, 0, 0, 0, 1, 0, 0, dx * scale, dy * scale, dz * scale, 0, 0, 0, 0, 1]);
        } finally {
            swept.delete();
        }
    }

    private joinsParts(index: number): boolean {
        const node = this.recipe.nodes[index]!;
        return node.op === "compound" || node.op === "union" || (node.op === "transform" && this.joinsParts(node.of));
    }

    private partCount(index: number, counted: Map<number, number>): number {
        const known = counted.get(index);
        if (known !== undefined) {
            return known;
        }
        const node = this.recipe.nodes[index]!;
        const count = node.op === "compound" || node.op === "union"
            ? node.of.reduce((sum, child) => sum + this.partCount(child, counted), 0)
            : node.op === "transform" ? this.partCount(node.of, counted) : 1;
        counted.set(index, count);
        return count;
    }

    private toolParts(index: number): Manifold3D.Manifold[] {
        const parts: Manifold3D.Manifold[] = [];
        try {
            if (this.partCount(index, new Map()) > MAX_TOOL_PARTS) {
                parts.push(this.solid(index).translate([0, 0, 0]));
            } else {
                this.collectParts(index, [], parts);
            }
            return parts;
        } catch (thrown) {
            parts.forEach(release);
            throw thrown;
        }
    }

    private collectParts(index: number, above: readonly Base.TransformMatrix[], into: Manifold3D.Manifold[]): void {
        const node = this.recipe.nodes[index]!;
        if (node.op === "compound" || node.op === "union") {
            node.of.forEach((child) => this.collectParts(child, above, into));
            return;
        }
        if (node.op === "transform" && this.joinsParts(node.of)) {
            this.collectParts(node.of, [node.matrix, ...above], into);
            return;
        }
        let part = this.solid(index).translate([0, 0, 0]);
        try {
            for (const matrix of above) {
                const moved = part.transform(matrix);
                part.delete();
                part = moved;
            }
        } catch (thrown) {
            part.delete();
            throw thrown;
        }
        into.push(part);
    }

    private reachedParts(index: number, outline: CutOutline, into: Manifold3D.Manifold[]): void {
        const parts = this.toolParts(index);
        try {
            for (const part of parts) {
                into.push(reachedThrough(part, outline, this.recipe.tolerance));
            }
        } finally {
            parts.forEach(release);
        }
    }

    private trimmed(solid: Manifold3D.Manifold, tool: Base.RecipeHalfSpaceNode): Manifold3D.Manifold {
        const [nx, ny, nz] = tool.normal;
        const length = Math.hypot(nx, ny, nz);
        const offset = (nx * tool.origin[0] + ny * tool.origin[1] + nz * tool.origin[2]) / length;
        const kept = noCoarserThan(solid.translate([0, 0, 0]), this.recipe.tolerance);
        try {
            return kept.trimByPlane([-nx / length, -ny / length, -nz / length], -offset);
        } finally {
            release(kept);
        }
    }

    private subtracted(solid: Manifold3D.Manifold, tools: readonly Manifold3D.Manifold[]): Manifold3D.Manifold {
        const [host, ...openings] = copiesNoCoarserThan([solid, ...tools], this.recipe.tolerance);
        let joined: Manifold3D.Manifold | undefined;
        try {
            joined = this.wasm.Manifold.union(openings);
            return host!.subtract(joined);
        } finally {
            openings.forEach(release);
            release(host);
            release(joined);
        }
    }

    private cut(solid: Manifold3D.Manifold, toolIndex: number, outline: CutOutline): Manifold3D.Manifold {
        const tools: Manifold3D.Manifold[] = [];
        try {
            this.reachedParts(toolIndex, outline, tools);
            return this.subtracted(solid, tools);
        } finally {
            tools.forEach(release);
        }
    }

    private difference(node: Base.RecipeDifferenceNode): Manifold3D.Manifold {
        let outline: CutOutline | undefined;
        let current: Manifold3D.Manifold | undefined;
        try {
            for (const toolIndex of node.tools) {
                const previous = current;
                const solid = previous ?? this.solid(node.of);
                const tool = this.built[toolIndex];
                try {
                    if (isHalfSpace(tool)) {
                        current = this.trimmed(solid, tool);
                        if (outline) {
                            releaseOutline(outline);
                        }
                        outline = undefined;
                    } else {
                        outline ??= outlineOf(solid);
                        current = this.cut(solid, toolIndex, outline);
                    }
                } finally {
                    release(previous);
                }
            }
        } finally {
            if (outline) {
                releaseOutline(outline);
            }
        }
        return current!;
    }

    private voids(node: Base.RecipeVoidsNode): Manifold3D.Manifold {
        const host = this.solid(node.host);
        const built = node.openings.filter((opening) => !this.failed.has(opening));
        if (built.length === 0) {
            return host.translate([0, 0, 0]);
        }
        const outline = outlineOf(host);
        const tools: Manifold3D.Manifold[] = [];
        try {
            for (const opening of built) {
                this.reachedParts(opening, outline, tools);
            }
            return this.subtracted(host, tools);
        } finally {
            tools.forEach(release);
            releaseOutline(outline);
        }
    }

    private triangles(node: Base.RecipeTrianglesNode, index: number): Manifold3D.Manifold {
        const positions = this.recipe.buffers.f64.subarray(node.positions[0], node.positions[0] + node.positions[1]);
        const indices = this.recipe.buffers.i32.subarray(node.indices[0], node.indices[0] + node.indices[1]);
        const mesh = new this.wasm.Mesh({ numProp: POSITION_PROPERTIES, vertProperties: Float32Array.from(positions), triVerts: Uint32Array.from(indices) });
        mergeOpenEdges(mesh);
        try {
            return manifoldOfMesh(this.wasm, mesh);
        } catch (error) {
            throw new Error(`Recipe node ${index} is a triangle mesh that is not closed, so it cannot be built as a solid`, { cause: error });
        }
    }
}

export function executeRecipe(wasm: Manifold3D.ManifoldToplevel, recipe: Base.Recipe, circularSegments: number, placing: RootPlacing, emptyWhenFailed: boolean): Manifold3D.Manifold[] {
    return new RecipeExecutor(wasm, recipe, circularSegments, placing, emptyWhenFailed).run();
}

export function executeRecipeNodes(wasm: Manifold3D.ManifoldToplevel, recipe: Base.Recipe, circularSegments: number, emptyWhenFailed: boolean, nodes: readonly number[]): Map<number, Manifold3D.Manifold | undefined> {
    return new RecipeExecutor(wasm, recipe, circularSegments, asTheRecipeSays, emptyWhenFailed).solidsOf(nodes);
}

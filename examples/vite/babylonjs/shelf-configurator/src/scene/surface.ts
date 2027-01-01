import { Mesh, VertexBuffer, VertexData } from "@babylonjs/core";
import type { Material, Scene } from "@babylonjs/core";
import { axisOf, inFace } from "../light/light-atlas";
import type { LightAtlas } from "../light/light-atlas";
import { LIGHT_PLACE, LIGHT_PLACE_DEEP } from "../light/light-plugin";
import type { FaceIndex, LightBox, Rect } from "../light/light-types";
import type { KernelMesh, Point } from "../shelf/shelf-types";
import type { Move, SurfacePaint, Triangles } from "./scene-types";

const WHITE: Point = [1, 1, 1];
const AXES = [0, 1, 2] as const;
const OFF_THE_ATLAS = -1;
const stays: Move = (point) => point;

const known = new WeakMap<KernelMesh, Triangles>();

function trianglesOf(mesh: KernelMesh): Triangles {
    const before = known.get(mesh);
    if (before) {
        return before;
    }
    const count = mesh.faceList.reduce((sum, { triIndexes }) => sum + triIndexes.length, 0) * 3;
    const made = { points: new Float32Array(count), normals: new Float32Array(count) };
    let at = 0;
    for (const { vertexCoord, normalCoord, triIndexes } of mesh.faceList) {
        for (let corner = 0; corner < triIndexes.length; corner += 3) {
            for (const turn of [0, 2, 1]) {
                const index = (triIndexes[corner + turn] ?? 0) * 3;
                for (const axis of AXES) {
                    made.points[at] = vertexCoord[index + axis] ?? 0;
                    made.normals[at] = normalCoord[index + axis] ?? 0;
                    at++;
                }
            }
        }
    }
    known.set(mesh, made);
    return made;
}

class Column {
    private data = new Float32Array(1024);
    private used = 0;

    get length(): number {
        return this.used;
    }

    push2(a: number, b: number): void {
        const at = this.room(2);
        this.data[at] = a;
        this.data[at + 1] = b;
    }

    push3(a: number, b: number, c: number): void {
        const at = this.room(3);
        this.data[at] = a;
        this.data[at + 1] = b;
        this.data[at + 2] = c;
    }

    push4(a: number, b: number, c: number, d: number): void {
        this.push2(a, b);
        this.push2(c, d);
    }

    values(): Float32Array {
        return this.data.subarray(0, this.used);
    }

    private room(wanted: number): number {
        const at = this.used;
        this.used += wanted;
        if (this.used > this.data.length) {
            const grown = new Float32Array(this.data.length * 2);
            grown.set(this.data);
            this.data = grown;
        }
        return at;
    }
}

export class Surface {
    private readonly positions = new Column();
    private readonly normals = new Column();
    private readonly uvs = new Column();
    private readonly places = new Column();
    private readonly deepPlaces = new Column();
    private readonly colours = new Column();
    private readonly atlas: LightAtlas;

    constructor(atlas: LightAtlas) {
        this.atlas = atlas;
    }

    get empty(): boolean {
        return this.positions.length === 0;
    }

    addMesh(mesh: KernelMesh, paint: SurfacePaint): void {
        this.addTriangles(trianglesOf(mesh), paint);
    }

    addQuad([a, b, c, d]: readonly [Point, Point, Point, Point], normal: Point, paint: SurfacePaint): void {
        const corners = [a, b, c, a, c, d];
        this.addTriangles({ points: new Float32Array(corners.flat()), normals: new Float32Array(corners.flatMap(() => normal)) }, paint);
    }

    drawAs(mesh: Mesh): void {
        const data = new VertexData();
        const count = this.positions.length / 3;
        data.positions = this.positions.values();
        data.normals = this.normals.values();
        data.uvs = this.uvs.values();
        data.colors = this.colours.values();
        data.indices = Uint32Array.from({ length: count }, (_, index) => index);
        data.applyToMesh(mesh, false);
        mesh.setVerticesBuffer(new VertexBuffer(mesh.getEngine(), this.places.values(), LIGHT_PLACE, { updatable: false, stride: 4 }));
        mesh.setVerticesBuffer(new VertexBuffer(mesh.getEngine(), this.deepPlaces.values(), LIGHT_PLACE_DEEP, { updatable: false, stride: 2 }));
    }

    meshed(name: string, scene: Scene, material: Material): Mesh {
        const mesh = new Mesh(name, scene);
        this.drawAs(mesh);
        mesh.material = material;
        mesh.receiveShadows = true;
        return mesh;
    }

    private addTriangles({ points, normals }: Triangles, { box, lay, colour = WHITE, shade, move = stays }: SurfacePaint): void {
        const [origin, right, up, deep] = [move([0, 0, 0]), move([1, 0, 0]), move([0, 1, 0]), move([0, 0, 1])];
        const [ax, ay, az] = [right[0] - origin[0], right[1] - origin[1], right[2] - origin[2]];
        const [bx, by, bz] = [up[0] - origin[0], up[1] - origin[1], up[2] - origin[2]];
        const [cx, cy, cz] = [deep[0] - origin[0], deep[1] - origin[1], deep[2] - origin[2]];
        const across = [by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx] as const;
        const over = [cy * az - cz * ay, cz * ax - cx * az, cx * ay - cy * ax] as const;
        const into = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx] as const;
        const drawn = new Float32Array(9);
        const rects = this.atlas.rectsOf(box.slot);
        for (let at = 0; at < points.length; at += 9) {
            const facing: Point = [0, 0, 0];
            for (let corner = 0; corner < 9; corner += 3) {
                const [x, y, z] = [normals[at + corner] ?? 0, normals[at + corner + 1] ?? 0, normals[at + corner + 2] ?? 0];
                const nx = x * across[0] + y * over[0] + z * into[0];
                const ny = x * across[1] + y * over[1] + z * into[1];
                const nz = x * across[2] + y * over[2] + z * into[2];
                const length = Math.hypot(nx, ny, nz) || 1;
                drawn[corner] = nx / length;
                drawn[corner + 1] = ny / length;
                drawn[corner + 2] = nz / length;
                facing[0] += nx;
                facing[1] += ny;
                facing[2] += nz;
            }
            const seen = facesTowards(facing, rects);
            for (let corner = 0; corner < 9; corner += 3) {
                const [x, y, z] = [points[at + corner] ?? 0, points[at + corner + 1] ?? 0, points[at + corner + 2] ?? 0];
                const here: Point = [origin[0] + x * ax + y * bx + z * cx, origin[1] + x * ay + y * by + z * cy, origin[2] + x * az + y * bz + z * cz];
                const normal: Point = [drawn[corner] ?? 0, drawn[corner + 1] ?? 0, drawn[corner + 2] ?? 0];
                const dim = shade ? shade(normal) : 1;
                const [u, v] = lay ? lay([x, y, z], facing) : [0, 0];
                this.positions.push3(...here);
                this.normals.push3(...normal);
                this.uvs.push2(u, v);
                this.colours.push4(colour[0] * dim, colour[1] * dim, colour[2] * dim, 1);
                this.addPlace(this.places, rects[seen[0]], box, seen[0], here);
                this.addPlace(this.places, rects[seen[1]], box, seen[1], here);
                this.addPlace(this.deepPlaces, rects[seen[2]], box, seen[2], here);
            }
        }
    }

    private addPlace(column: Column, rect: Rect | undefined, { center, size }: LightBox, face: FaceIndex, point: Point): void {
        if (!rect) {
            column.push2(OFF_THE_ATLAS, OFF_THE_ATLAS);
            return;
        }
        const [first, second] = inFace(axisOf(face));
        column.push2(rect[0] + shareOf(point, center, size, first) * rect[2], rect[1] + shareOf(point, center, size, second) * rect[3]);
    }
}

const shareOf = (point: Point, center: Point, size: Point, axis: 0 | 1 | 2): number => Math.min(Math.max((point[axis] - center[axis]) / size[axis] + 0.5, 0), 1);

function facesTowards([x, y, z]: Point, rects: readonly (Rect | undefined)[]): [FaceIndex, FaceIndex, FaceIndex] {
    const seen: [FaceIndex, FaceIndex, FaceIndex] = [x >= 0 ? 0 : 1, y >= 0 ? 2 : 3, z >= 0 ? 4 : 5];
    return seen.some((face) => rects[face]) ? seen : [x >= 0 ? 1 : 0, y >= 0 ? 3 : 2, z >= 0 ? 5 : 4];
}

export function addBlock(surface: Surface, low: Point, high: Point, paint: SurfacePaint): void {
    const corner = (x: 0 | 1, y: 0 | 1, z: 0 | 1): Point => [x ? high[0] : low[0], y ? high[1] : low[1], z ? high[2] : low[2]];
    surface.addQuad([corner(0, 0, 0), corner(1, 0, 0), corner(1, 1, 0), corner(0, 1, 0)], [0, 0, -1], paint);
    surface.addQuad([corner(1, 0, 1), corner(0, 0, 1), corner(0, 1, 1), corner(1, 1, 1)], [0, 0, 1], paint);
    surface.addQuad([corner(0, 0, 1), corner(0, 0, 0), corner(0, 1, 0), corner(0, 1, 1)], [-1, 0, 0], paint);
    surface.addQuad([corner(1, 0, 0), corner(1, 0, 1), corner(1, 1, 1), corner(1, 1, 0)], [1, 0, 0], paint);
    surface.addQuad([corner(0, 1, 0), corner(1, 1, 0), corner(1, 1, 1), corner(0, 1, 1)], [0, 1, 0], paint);
    surface.addQuad([corner(0, 0, 1), corner(1, 0, 1), corner(1, 0, 0), corner(0, 0, 0)], [0, -1, 0], paint);
}

export function mainAxis(normal: Point): 0 | 1 | 2 {
    const [x, y, z] = [Math.abs(normal[0]), Math.abs(normal[1]), Math.abs(normal[2])];
    return x >= y && x >= z ? 0 : y >= z ? 1 : 2;
}

import { BaseBitByBit } from "@bitbybit-dev/base";
import type { MeshFileLook, MeshFilePart } from "@bitbybit-dev/base/lib/api/services/helpers/files/mesh-file-types";
import { axesToMatrix, squareFrame } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { autoSmoothed } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/auto-smooth";
import { movedMesh } from "@bitbybit-dev/base/lib/api/services/helpers/mesh/mesh-moved";
import type { LookedMeshes } from "./draw-bodies-types";
import { BODY_LOOK } from "./draw-bodies.constants";
import type * as Inputs from "./inputs";
import { mergedMeshBuffers } from "./mesh-buffers";

type ShapeBody = Inputs.Simulation.ShapeBody;
type IndexedMesh = Inputs.Base.IndexedMesh;
type Matrix = Inputs.Base.TransformMatrix;

const TRIPLE = 3;
const OWN_FRAME: Inputs.Base.Frame = { origin: [0, 0, 0], normal: [0, 0, 1], direction: [1, 0, 0] };

const { mesh } = new BaseBitByBit();

const lookOf = ({ color, metallic, roughness }: ShapeBody): MeshFileLook =>
    ({ ...BODY_LOOK, color: color ?? BODY_LOOK.color, metallic: metallic ?? BODY_LOOK.metallic, roughness: roughness ?? BODY_LOOK.roughness });

const shaded = (given: IndexedMesh): IndexedMesh => {
    if (given.normals?.length === given.positions.length) {
        return given;
    }
    const { positions, indices } = given;
    return autoSmoothed(Float32Array.from(Array.from(indices).flatMap(at => [positions[at * TRIPLE]!, positions[at * TRIPLE + 1]!, positions[at * TRIPLE + 2]!])));
};

const solidOf = (body: ShapeBody): IndexedMesh => {
    switch (body.type) {
        case "mesh":
            return shaded(body.mesh);
        case "revolved":
            return mesh.revolve({ ...body, frame: OWN_FRAME });
        default:
            return mesh.extrude({ ...body, frame: OWN_FRAME });
    }
};

const placesOf = ({ frames = [OWN_FRAME] }: ShapeBody): Matrix[] => frames.flatMap(({ origin, normal, direction }) => {
    const axes = squareFrame(origin, normal, direction);
    return typeof axes === "string" ? [] : [axesToMatrix(axes)];
});

const meshesOf = (body: ShapeBody): IndexedMesh[] => {
    const places = placesOf(body);
    if (places.length === 0) {
        return [];
    }
    const solid = solidOf(body);
    return places.map(place => movedMesh(place, solid));
};

export function partsOfBodies(bodies: readonly ShapeBody[]): MeshFilePart[] {
    const sameLook = new Map<string, LookedMeshes>();
    bodies.forEach(body => {
        const look = lookOf(body);
        const key = JSON.stringify(look);
        sameLook.set(key, { look, meshes: [...sameLook.get(key)?.meshes ?? [], ...meshesOf(body)] });
    });
    return [...sameLook.values()].filter(({ meshes }) => meshes.length > 0).map(({ look, meshes }) => {
        const { positions, indices, normals } = mergedMeshBuffers(meshes);
        return { names: [], look, mesh: { positions: Array.from(positions), indices: Array.from(indices), normals: Array.from(normals) } };
    });
}

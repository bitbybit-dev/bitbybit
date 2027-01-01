import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import { OWN_FRAME } from "./mechanisms.constants";

const { frame, mesh } = base;

const meshesOf = (body: Simulation.ShapeBody): Base.IndexedMesh[] => {
    const { frames } = body;
    if (body.type === "mesh") {
        return frames?.map(place => mesh.transformMesh({ mesh: body.mesh, transformation: frame.toMatrix({ frame: place }) })) ?? [body.mesh];
    }
    return (frames ?? [OWN_FRAME]).map(place => (body.type === "revolved" ? mesh.revolve({ ...body, frame: place }) : mesh.extrude({ ...body, frame: place })));
};

export const bodyMeshes = (bodies: readonly Simulation.ShapeBody[]): Base.IndexedMesh[] => bodies.flatMap(meshesOf);

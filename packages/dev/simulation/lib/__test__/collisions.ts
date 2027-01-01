import type { Base } from "@bitbybit-dev/base";
import { Simulation } from "../api/inputs/simulation-inputs";
import { SimulationService } from "../api/simulation-service";
import { bodyMeshes } from "../mechanisms/body-meshes";
import { frameAt } from "./mechanisms";

type Mechanism = Simulation.Mechanism;

export interface Block {
    size?: Base.Vector3;
    at?: Base.Point3;
}

const { mechanisms } = new SimulationService();

export const blockBody = ({ size: [length, width, height] = [1, 1, 1], at: [x, y, z] = [0, 0, 0] }: Block = {}): Simulation.ExtrudedBody => ({
    type: "extruded", outline: [[-length / 2, -width / 2], [length / 2, -width / 2], [length / 2, width / 2], [-length / 2, width / 2]], depth: height, frames: [frameAt([x, y, z - height / 2])],
});

export const blockShape = (block: Block = {}): Simulation.LinkShape => ({ bodies: [blockBody(block)], frame: frameAt([0, 0, 0]) });

export const blockMesh = (block: Block = {}): Base.IndexedMesh => bodyMeshes([blockBody(block)])[0]!;

export const slider = (name: string, block: Block = {}, unit?: Mechanism["unit"]): Mechanism => mechanisms.create({
    joints: [mechanisms.joint({ name: `slide of ${name}`, type: Simulation.jointTypeEnum.slider, child: name, frame: frameAt([0, 0, 0], [1, 0, 0]) })],
    links: [{ name, shape: blockShape(block) }], ...(unit === undefined ? {} : { unit }),
});

export const poseOf = (mechanism: Mechanism, values?: number[]): Simulation.MechanismPose => mechanisms.pose({ mechanism, ...(values === undefined ? {} : { values }) });

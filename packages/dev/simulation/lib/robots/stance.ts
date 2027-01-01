import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { SimulationMechanisms } from "../api/services/mechanisms";
import { STANCE_WEIGHTS } from "./humanoid.constants";
import { SIDES } from "./robot-frames";

export const stanceOf = (mechanisms: SimulationMechanisms, mechanism: Simulation.Mechanism, knees: number, elbows: number): Simulation.HumanoidStance => {
    const { connectors } = mechanisms.pose({ mechanism });
    const frameOf = (connector: string): Base.Frame => {
        const found = connectors.find(({ name }) => name === connector);
        if (found === undefined) {
            throw new InputError(`\`mechanism\` has no connector \`${connector}\`; pass a humanoid as \`robots.humanoid\` returns it.`, "mechanism");
        }
        return found.frame;
    };
    const up = frameOf("left sole").normal;
    const bent = new Map(SIDES.flatMap(([side]): [string, number][] => [[`${side} knee`, knees], [`${side} elbow`, elbows]]));
    const targets = [
        ...SIDES.map(([side]) => mechanisms.frameTarget({ connector: `${side} sole`, frame: frameOf(`${side} sole`), must: true })),
        ...Object.entries(STANCE_WEIGHTS).map(([connector, weight]) => mechanisms.directionTarget({ connector, direction: up, weight })),
    ];
    const support = SIDES.flatMap(([side]) => [`${side} heel`, `${side} toe`]).map(connector => frameOf(connector).origin);
    const start = mechanisms.inspect({ mechanism }).values.map(({ joint, modelled }) => bent.get(joint) ?? modelled);
    const bends = [...bent].map(([joint, value]) => mechanisms.valueTarget({ joint, value }));
    const { values } = mechanisms.reach({ mechanism, targets: [...targets, ...bends], values: start, support, up });
    return { values, targets, support, up };
};

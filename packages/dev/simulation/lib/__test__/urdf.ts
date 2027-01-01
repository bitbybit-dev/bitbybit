import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { SimulationMechanisms } from "../api/services/mechanisms";
import { base, inRadians } from "../kinematics/geometry";

export const robotText = (...parts: readonly string[]): string => `<?xml version="1.0"?>\n<robot name="test">${parts.join("\n")}</robot>`;

export const linkText = (name: string, inside = ""): string => `<link name="${name}">${inside}</link>`;

export const jointText = (name: string, type: string, parent: string, child: string, inside = ""): string =>
    `<joint name="${name}" type="${type}"><parent link="${parent}"/><child link="${child}"/>${inside}</joint>`;

export const visualText = (geometry: string, inside = "", kind = "visual"): string => `<${kind}>${inside}<geometry>${geometry}</geometry></${kind}>`;

export const TURN_LIMITS = "<limit lower=\"-1\" upper=\"2\" effort=\"10\" velocity=\"3\"/>";

export const HAND_URDF = robotText(
    "<material name=\"steel\"><color rgba=\"0.5 0.5 0.5 1\"/></material>",
    linkText("base_link", visualText("<cylinder radius=\"0.1\" length=\"0.2\"/>", "<origin xyz=\"0 0 0.1\"/><material name=\"steel\"/>")),
    linkText("arm", `<inertial><origin xyz="0.15 0 0"/><mass value="2"/></inertial>${visualText("<box size=\"0.3 0.06 0.04\"/>", "<origin xyz=\"0.15 0.01 0\" rpy=\"0.3 0 0\"/>")}${visualText("<sphere radius=\"0.05\"/>")}`),
    linkText("left", visualText("<box size=\"0.02 0.01 0.1\"/>")), linkText("right"), linkText("tool0"),
    jointText("shoulder", "revolute", "base_link", "arm", `<origin xyz="0 0 0.2" rpy="0 0.4 0.2"/><axis xyz="0 1 0"/>${TURN_LIMITS}`),
    jointText("grip", "prismatic", "arm", "left", "<origin xyz=\"0.3 0 0\"/><axis xyz=\"0 1 0\"/><limit lower=\"0.01\" upper=\"0.04\" velocity=\"0.1\"/>"),
    jointText("other grip", "prismatic", "arm", "right", "<origin xyz=\"0.3 0 0\"/><axis xyz=\"0 -1 0\"/><mimic joint=\"grip\"/><limit lower=\"0\" upper=\"0.04\"/>"),
    jointText("flange", "fixed", "arm", "tool0", "<origin xyz=\"0.35 0 0\" rpy=\"0 1.5707963267948966 0\"/>"),
);

const originText = (parent: Base.Frame, own: Base.Frame): string => {
    const local = base.frame.frameToLocal({ parent, child: own });
    const angles = base.transforms.quaternionToEuler({ quaternion: base.transforms.quaternionFromFrame({ frame: local }) });
    return `<origin xyz="${local.origin.join(" ")}" rpy="${angles.map(inRadians).join(" ")}"/>`;
};

const MOVES: Readonly<Record<string, string>> = { revolute: "revolute", slider: "prismatic", fastened: "fixed" };

export const urdfOf = (mechanisms: SimulationMechanisms, mechanism: Simulation.Mechanism): string => {
    const { values } = mechanisms.inspect({ mechanism });
    const free = { ...mechanism, joints: mechanism.joints.map(({ limits: _limits, ...joint }) => joint) };
    const pose = mechanisms.pose({ mechanism: free, values: values.map(() => 0) });
    const frames = new Map(pose.joints.map(({ child, frame }) => [child, frame]));
    const foot = pose.connectors.find(({ name }) => name === "base")!;
    const tool = pose.connectors.find(({ name }) => name === "tool")!;
    const frameOf = (link: string | undefined): Base.Frame => frames.get(link ?? "") ?? foot.frame;
    const names = [...new Set([foot.link, ...mechanism.joints.map(({ child }) => child)])];
    const inUrdf = (kind: string, value: number): number => (kind === "angle" ? inRadians(value) : value);
    return robotText(
        ...names.map(name => linkText(name)), linkText("tool0"), jointText("tool", "fixed", tool.link, "tool0", originText(frameOf(tool.link), tool.frame)),
        ...mechanism.joints.map(({ name, type, parent, child }) => {
            const { kind = "angle", least = -1, most = 1, fastest = 0 } = values.find(({ joint }) => joint === name) ?? {};
            return jointText(name, MOVES[type]!, parent ?? foot.link, child, `${originText(frameOf(parent), frameOf(child))}<axis xyz="0 0 1"/><limit lower="${inUrdf(kind, least)}" upper="${inUrdf(kind, most)}" velocity="${inUrdf(kind, fastest)}"/>`);
        }),
    );
};

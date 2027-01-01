import type { Simulation } from "../api/inputs/simulation-inputs";
import { frameAt, FRONT, UP } from "./robot-frames";

export const rail = (length: number): Simulation.Mechanism => ({
    joints: [{ name: "rail", type: "slider", parent: "rail bed", child: "carriage", frame: frameAt([0, 0, 0], FRONT, UP), limits: { offset: [0, length] } }],
    links: [{ name: "rail bed" }],
    connectors: [
        { name: "base", link: "rail bed", frame: frameAt([0, 0, 0], UP, FRONT) },
        { name: "rail end", link: "rail bed", frame: frameAt([length, 0, 0], UP, FRONT) },
        { name: "carriage", link: "carriage", frame: frameAt([0, 0, 0], UP, FRONT) },
    ],
});

export const turntable = (height: number): Simulation.Mechanism => ({
    joints: [{ name: "turntable", type: "revolute", parent: "turntable foot", child: "table", frame: frameAt([0, 0, height], UP, FRONT) }],
    links: [{ name: "turntable foot" }],
    connectors: [
        { name: "base", link: "turntable foot", frame: frameAt([0, 0, 0], UP, FRONT) },
        { name: "table", link: "table", frame: frameAt([0, 0, height], UP, FRONT) },
    ],
});

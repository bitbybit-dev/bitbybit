import type { UrdfMotion } from "./urdf-types";

export const MOTIONS: ReadonlyMap<string, UrdfMotion> = new Map([
    ["revolute", "turns"], ["continuous", "turns"], ["prismatic", "slides"], ["fixed", "none"], ["planar", "plane"], ["floating", "free"], ["spherical", "ball"],
]);
export const TOOL_ENDS = ["tool0", "tcp", "ee_link"] as const;
export const READ_FILES = [".glb", ".stl", ".dae", ".obj"] as const;
export const SAME_SCALE = 1e-6;
export const RGBA = 4;
export const SAME_LIMIT = 1e-3;
export const BRIGHTEST = 255;

import type { KnownNames } from "./document-check-types";
import { checkPoint, isFreeId } from "./pen-check";
import { DesignProblem, pointer } from "./problems";
import { SKETCH_AXES, SKETCH_GROUND } from "./sketch-constraints.constants";
import { checkObject } from "./structure";

const isGround = (id: unknown): id is string => typeof id === "string" && SKETCH_GROUND.includes(id);

export const groundProblem = (id: string, part: "command" | "point"): string =>
    `"${id}" is the sketch's own ${SKETCH_AXES.includes(id) ? "axis" : "origin"} in its constraints: give the ${part} another id`;

export function checkSketchPoints(points: unknown, path: string, known: KnownNames, drawn: ReadonlySet<string>): void {
    if (!Array.isArray(points) || (points.length === 0 && known.isBeingDrawn !== true)) {
        throw new DesignProblem(path, "points is a list of { id, at }, places of their own in the sketch");
    }
    const taken = new Set(drawn);
    points.forEach((written: unknown, index) => {
        const at = pointer(path, index);
        const { id, at: place } = checkObject(written, ["id", "at"], at, false, "a point { id, at }");
        if (isGround(id)) {
            throw new DesignProblem(pointer(at, "id"), groundProblem(id, "point"));
        }
        if (!isFreeId(id, taken)) {
            throw new DesignProblem(pointer(at, "id"), "a point's id is distinct among the points and commands of its sketch, starts with a letter or _ and holds letters, digits, _ and -");
        }
        taken.add(id);
        checkPoint(place, pointer(at, "at"), known);
    });
}

import type { Inputs, Models } from "@bitbybit-dev/occt";

type ShapesHolder = { shapes?: unknown };

export class ShapeParser {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    static parse(obj: unknown, partShapes: Models.OCCT.ShapeWithId<Inputs.OCCT.TopoDSShapePointer>[]): any {
        const stack: unknown[] = [obj];
        const visited = new Set<unknown>();

        while (stack.length > 0) {
            const current = stack.pop();

            if (typeof current !== "object" || current === null || visited.has(current)) {
                continue;
            }
            visited.add(current);
            if (Array.isArray(current)) {
                for (let i = 0; i < current.length; i++) {
                    stack.push(current[i]);
                }
            } else {
                const keys = Object.keys(current);

                if (keys.includes("shapes")) {
                    const shapes = (current as ShapesHolder).shapes;

                    if (typeof shapes === "object" && shapes !== null) {
                        const held = shapes as Record<string, unknown>;
                        for (const key in held) {
                            const id = held[key];
                            if (id) {
                                held[key] = partShapes.find(s => s.id === id)?.shape;
                            }
                        }
                    }
                }

                for (const key in current) {
                    stack.push((current as Record<string, unknown>)[key]);
                }
            }
        }

        return obj;
    }
}
import type * as Inputs from "../../../inputs";
import { POSITION_SIZE } from "../geometry/matrices.constants";
import { triangulateFace } from "../geometry/triangulation";
import { add3, cross3, dot3, length3, subtract3 } from "../geometry/vectors";
import { CORNERS_OF_A_PLACED_PART, CORNERS_PER_BYTE, CORNERS_TESTED_PER_CORNER, FEWEST_CORNERS_READ, TURNED_BACK } from "./faces.constants";
import type { CornerValues, MeshFileShape } from "./mesh-file-types";
import { WorkBudget } from "./work-budget";

type Point3 = Inputs.Base.Point3;

const TRIANGLE = 3;

export const cornerBudget = (fileSize: number): ((corners: number) => void) => {
    const budget = WorkBudget.forInput(fileSize, CORNERS_PER_BYTE, FEWEST_CORNERS_READ);
    return corners => {
        if (!budget.spend(CORNERS_OF_A_PLACED_PART + corners)) {
            throw new Error("The file places its meshes so often that they make more triangles than are read");
        }
    };
};

export const fannedCorners = (counts: readonly number[]): number[] => {
    const corners: number[] = [];
    let first = 0;
    for (const count of counts) {
        for (let at = 1; at < count - 1; at++) {
            corners.push(first, first + at, first + at + 1);
        }
        first += count;
    }
    return corners;
};

export const strippedCorners = (first: number, count: number): number[] =>
    Array.from({ length: Math.max(0, count - 2) * TRIANGLE }, (_, at) => {
        const [triangle, corner] = [Math.floor(at / TRIANGLE), at % TRIANGLE];
        return first + triangle + (corner === 0 ? 0 : triangle % 2 === 0 ? corner : TRIANGLE - corner);
    });

const isFanTurnedBack = (fromFirst: readonly Point3[]): boolean => {
    const turns = fromFirst.slice(1, -1).map((point, at) => cross3(point, fromFirst[at + 2]!));
    const facing = turns.reduce(add3);
    const least = -TURNED_BACK * length3(facing);
    return turns.some((turn, at) => dot3(turn, facing) < least * length3(fromFirst[at + 1]!) * length3(fromFirst[at + 2]!));
};

const cutFaces = ({ values, indexes }: CornerValues, sizes: readonly number[]): number[] => {
    const pointOf = (corner: number): Point3 => {
        const at = indexes[corner]! * POSITION_SIZE;
        return [values[at]!, values[at + 1]!, values[at + 2]!];
    };
    const corners: number[] = [];
    let first = 0;
    for (const size of sizes) {
        const origin = pointOf(first);
        const face = Array.from({ length: size }, (_, at) => at);
        const fromFirst = face.map(at => subtract3(pointOf(first + at), origin));
        const cut = isFanTurnedBack(fromFirst) ? triangulateFace(fromFirst.flat(), [face], CORNERS_TESTED_PER_CORNER * size) : fannedCorners([size]);
        for (const at of cut) {
            corners.push(first + at);
        }
        first += size;
    }
    return corners;
};

export const pairedCorners = (places: CornerValues, normals: CornerValues | undefined, what: string, sizes?: readonly number[]): MeshFileShape => {
    const [count, facing] = [places.values.length / POSITION_SIZE, (normals?.values.length ?? 0) / POSITION_SIZE];
    const stray = places.indexes.find(at => !(at >= 0 && at < count));
    if (stray !== undefined) {
        throw new Error(`A face of the ${what} uses point ${stray} of the ${count} it has, counted from 0`);
    }
    const isShaded = normals !== undefined && normals.indexes.length === places.indexes.length && normals.indexes.every(at => at >= 0 && at < facing);
    const known = new Map<number, number>();
    const [positions, turned]: [number[], number[]] = [[], []];
    const corners = sizes === undefined ? Array.from(places.indexes.keys()) : cutFaces(places, sizes);
    const triangles = corners.map(corner => {
        const place = places.indexes[corner]!;
        const normal = isShaded ? normals.indexes[corner]! : 0;
        const key = place * Math.max(facing, 1) + normal;
        const at = known.get(key) ?? known.size;
        if (at === known.size) {
            known.set(key, at);
            for (let axis = 0; axis < POSITION_SIZE; axis++) {
                positions.push(places.values[place * POSITION_SIZE + axis]!);
                if (isShaded) {
                    turned.push(normals.values[normal * POSITION_SIZE + axis]!);
                }
            }
        }
        return at;
    });
    return { positions, normals: isShaded ? turned : undefined, triangles };
};

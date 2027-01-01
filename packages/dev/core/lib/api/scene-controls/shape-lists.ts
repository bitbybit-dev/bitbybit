import type { Base } from "@bitbybit-dev/base";
import type { PadAxis } from "./pad-types";
import type { ShapeLists } from "./shape-types";

export const numbersAt = (lists: ShapeLists, index: number): Base.Vector2 => [lists[0]?.[index] ?? 0, lists[1]?.[index] ?? 0];

export const withNumbers = (lists: ShapeLists, point: number, numbers: Base.Vector2): ShapeLists =>
    lists.map((list, axis) => list.map((number, index) => (index === point ? numbers[axis as PadAxis] : number)));

export function followed(lists: ShapeLists, described: ShapeLists, before: ShapeLists, held: number): ShapeLists {
    return described.map((list, axis) => {
        const [own = [], last = []] = [lists[axis], before[axis]];
        const isAlike = own.length === list.length;
        return list.map((number, index) => ((index === held || (isAlike && number === last[index])) ? own[index] ?? number : number));
    });
}

import type { Bay, Point } from "../shelf/shelf-types";
import { chanceOf } from "./chance";
import type { Book, GlazeId, Group, Pot, PotId, Print, Recipe, Space, Thing, ThingGroup } from "./things-types";

export const GROUPS_PER_BAY = 3;
export const COVERS = 48;
export const ARTWORKS = 4;

const HEADROOM = 2.5;
const SIDE = 2.5;
const BEHIND_THE_LAMP = 7;
const DEEPEST_BOOK = 19;

const POT_SIZE: Record<PotId, readonly [width: number, height: number]> = {
    floor: [29.6, 50], bottle: [12.2, 25], moon: [17.6, 18.2], bowl: [22.6, 7.8], gourd: [12.8, 20], cup: [9.8, 10.6], ring: [16.8, 16.8],
};

export const GLAZES: Record<GlazeId, Point> = {
    chalk: [0.74, 0.7, 0.63], sand: [0.5, 0.4, 0.29], terracotta: [0.4, 0.15, 0.075], charcoal: [0.035, 0.034, 0.033], sage: [0.2, 0.235, 0.17], brass: [0.83, 0.6, 0.27],
};

const setBack = ({ front, back }: Space): number => front + Math.min(Math.max((back - front - DEEPEST_BOOK) * 0.7, 0.4), BEHIND_THE_LAMP);

const width = ({ left, right }: Space): number => right - left;

function around(things: Thing[], low: Point, high: Point, colour: Point): Group {
    return { things, low, high, colour };
}

function row(space: Space, from: number, to: number, tones: readonly number[], toTheRight = false): Group | undefined {
    const { floor, room, chance } = space;
    const front = setBack(space);
    const tallest = Math.min(room - HEADROOM, 30);
    if (tallest < 15 || to - from < 9) {
        return undefined;
    }
    const books: Book[] = [];
    let at = from;
    let highest = 0;
    while (at < to) {
        const thick = chance(1.7, 4.3);
        if (at + thick > to) {
            break;
        }
        const high = Math.min(chance(18.5, 27), tallest);
        const tone = tones[Math.floor(chance(0, tones.length))] ?? 0;
        books.push({ kind: "book", corner: [at, floor, front + chance(0, 2)], size: [thick, high, chance(14, 19)], lean: 0, lying: false, turn: 0, cover: tone * 6 + Math.floor(chance(0, 6)) });
        at += thick + 0.06;
        highest = Math.max(highest, high);
    }
    const shift = toTheRight ? to - at : 0;
    books.forEach((book) => { book.corner[0] += shift; });
    const last = books.at(-1);
    if (last && !toTheRight && to - at > 9) {
        const angle = chance(9, 14);
        books.push({ ...last, corner: [at + 0.2, floor, last.corner[2]], size: [2.4, Math.min(last.size[1], tallest - 1), 16], lean: angle, cover: last.cover + 1 });
    }
    return around(books, [from + shift, floor, front + 1], [at + shift, floor + highest * 0.92, front + 17], [0.25, 0.21, 0.17]);
}

function stack(space: Space, middle: number, count: number, tones: readonly number[]): { group: Group; top: number } {
    const { floor, chance } = space;
    const front = setBack(space);
    const books: Book[] = [];
    let at = floor;
    let wide = chance(24, 27);
    for (let index = 0; index < count; index++) {
        const thick = chance(2, 3.6);
        const tone = tones[index % tones.length] ?? 0;
        books.push({ kind: "book", corner: [middle, at, front + 1], size: [thick, wide, 18 - index], lean: 0, lying: true, turn: chance(-5, 5), cover: tone * 6 + Math.floor(chance(0, 6)) });
        at += thick + 0.05;
        wide -= chance(0.6, 2.4);
    }
    return { group: around(books, [middle - 12, floor, front + 1], [middle + 12, at, front + 18], [0.25, 0.21, 0.17]), top: at };
}

function pot({ front, back }: Space, shape: PotId, glaze: GlazeId, x: number, foot: number, room: number, scale = 1): Group | undefined {
    const [wide, high] = POT_SIZE[shape];
    const size = Math.min(scale, (room - 1.5) / high);
    if (size < 0.45) {
        return undefined;
    }
    const made: Pot = { kind: "pot", foot: [x, foot, (front + back) / 2 - 1], size, shape, glaze };
    const reach = wide * size * 0.4;
    const flat = shape === "ring" ? 1.4 : reach;
    return around([made], [x - reach, foot, made.foot[2] - flat], [x + reach, foot + high * size * 0.96, made.foot[2] + flat], GLAZES[glaze]);
}

function print({ floor, room, back }: Space, x: number, art: number, wanted: number): Group | undefined {
    const high = Math.min(room - 2, wanted);
    if (high < 16) {
        return undefined;
    }
    const wide = high * 0.74;
    const made: Print = { kind: "print", foot: [x, floor, back - 5.5], width: wide, height: high, art };
    return around([made], [x - wide / 2, floor, back - 5], [x + wide / 2, floor + high * 0.98, back - 1], [0.55, 0.52, 0.47]);
}

const RECIPES: Recipe[] = [
    (space) => [row(space, space.left + SIDE, space.left + width(space) * 0.62, [0, 1, 4]), pot(space, "moon", "chalk", space.right - width(space) * 0.19, space.floor, space.room)],
    (space) => {
        const pile = stack(space, space.left + width(space) * 0.3, 3, [3, 0, 2]);
        return [pile.group, pot(space, "cup", "charcoal", space.left + width(space) * 0.3, pile.top, space.floor + space.room - pile.top), pot(space, "bottle", "terracotta", space.right - width(space) * 0.2, space.floor, space.room, 1.1)];
    },
    (space) => [row(space, space.left + SIDE, space.right - SIDE - 1, [5, 2, 0, 1])],
    (space) => [print(space, space.left + width(space) * 0.4, 0, 40), pot(space, "gourd", "sage", space.right - width(space) * 0.18, space.floor, space.room, 0.95)],
    (space) => [pot(space, "bowl", "chalk", space.left + width(space) * 0.32, space.floor, space.room), row(space, space.left + width(space) * 0.56, space.right - SIDE, [2, 3], true)],
    (space) => {
        const pile = stack(space, space.right - width(space) * 0.34, 4, [0, 4, 5, 1]);
        return [pot(space, "gourd", "sand", space.left + width(space) * 0.2, space.floor, space.room, 1.15), pile.group, pot(space, "ring", "brass", space.right - width(space) * 0.34, pile.top, space.floor + space.room - pile.top, 0.9)];
    },
    (space) => [row(space, space.left + width(space) * 0.34, space.right - SIDE, [4, 1, 5], true), pot(space, "bottle", "charcoal", space.left + width(space) * 0.17, space.floor, space.room)],
    (space) => [print(space, space.right - width(space) * 0.36, 1, 36), pot(space, "moon", "terracotta", space.left + width(space) * 0.24, space.floor, space.room, 0.85)],
];

const ORDER = [[6, 1, 0, 5], [3, 2, 4, 1], [2, 5, 7, 0], [0, 3, 5, 2]];

export function thingsOf(bays: Bay[], floor = 0.02): ThingGroup[] {
    return bays.flatMap(({ column, index, size, center }) => {
        const space: Space = {
            left: center[0] - size[0] / 2, right: center[0] + size[0] / 2, floor: center[1] - size[1] / 2 + floor, room: size[1] - floor,
            front: center[2] - size[2] / 2, back: center[2] + size[2] / 2, chance: chanceOf(`${column}/${index}`),
        };
        const turn = ORDER[column]?.[index] ?? (column * 3 + index * 5) % RECIPES.length;
        return (RECIPES[turn]?.(space) ?? []).flatMap((group, place) => (group ? [{ ...group, slot: `thing${column}.${index * GROUPS_PER_BAY + place}` }] : []));
    });
}

import { IDENTITY_MATRIX, POSITION_SIZE } from "../geometry/matrices.constants";
import { pairedCorners } from "./faces";
import { FEWEST_CORNERS_OF_A_FACE } from "./faces.constants";
import type { MeshFilePiece, ObjGroup } from "./mesh-file-types";

const OPENING_LINE = /^(?:(?:#.*)?|(?:mtllib|usemtl|maplib|usemap|o|g|s|mg|v|vn|vt|vp|f|l|p|bevel|c_interp|d_interp|lod|cstype|deg)(?:\s.*)?)$/;
const NUMBERED_LINE = /^(?:v|vn|f)\s/;
const OPENING_LINES = 8;
const OPENING_CHARACTERS = 4096;

const linesOf = (text: string): string[] => text.replace(/\\\r?\n/g, " ").split("\n").map(line => line.trim());

const indexOf = (written: string | undefined, count: number): number => {
    const at = Number(written === "" ? undefined : written);
    return at < 0 ? count + at : at - 1;
};

export const isObj = (text: string): boolean => {
    const lines = linesOf(text.slice(0, OPENING_CHARACTERS)).slice(0, OPENING_LINES);
    return lines.some(line => line !== "") && lines.every(line => OPENING_LINE.test(line));
};

export function piecesOfObj(text: string): MeshFilePiece[] {
    const [places, normals]: [number[], number[]] = [[], []];
    const groups = new Map<string, ObjGroup>();
    let [object, group] = ["", ""];
    const read = (into: number[], words: readonly string[]): void => {
        const point = words.slice(0, POSITION_SIZE).map(Number);
        if (point.length < POSITION_SIZE || !point.every(Number.isFinite)) {
            throw new Error("A point or normal of the OBJ is not three finite numbers");
        }
        into.push(...point);
    };
    const readFace = (words: readonly string[]): void => {
        const key = JSON.stringify([object, group]);
        const known = groups.get(key) ?? { names: [object, group].filter(name => name !== ""), sizes: [], corners: [], normals: [] };
        groups.set(key, known);
        if (words.length < FEWEST_CORNERS_OF_A_FACE) {
            return;
        }
        known.sizes.push(words.length);
        for (const [place, , normal] of words.map(word => word.split("/"))) {
            known.corners.push(indexOf(place, places.length / POSITION_SIZE));
            known.normals.push(indexOf(normal, normals.length / POSITION_SIZE));
        }
    };
    for (const line of linesOf(text)) {
        const [keyword, ...words] = (NUMBERED_LINE.test(line) ? line.split("#", 1)[0]!.trimEnd() : line).split(/\s+/);
        if (keyword === "v") {
            read(places, words);
        } else if (keyword === "vn") {
            read(normals, words);
        } else if (keyword === "f") {
            readFace(words);
        } else if (keyword === "o") {
            [object, group] = [words.join(" "), ""];
        } else if (keyword === "g") {
            group = words.join(" ");
        }
    }
    return [...groups.values()].map(({ names, sizes, corners, normals: turned }) =>
        ({ ...pairedCorners({ values: places, indexes: corners }, { values: normals, indexes: turned }, "OBJ", sizes), names, look: undefined, matrix: [...IDENTITY_MATRIX] }));
}

import { isRecord } from "@bitbybit-dev/base";
import { DesignProblem, pointer } from "./problems";
import { checkKeys, checkObject } from "./structure";
import type { KnownNames, PenCommandKeys } from "./document-check-types";
import { checkNumber, twoNumbers } from "./value-checks";
import { DIMENSIONS, GEAR_NUMBERS, NAME_ID, RACK_NUMBERS } from "./constants";

const RELATIVE = ["relative"];

/** Every command of a sketch's pen; what the drawing commands hold is what their own inputs do. */
export const PEN_COMMANDS: ReadonlyMap<string, PenCommandKeys> = new Map<string, PenCommandKeys>([
    ["line", { needs: ["to"], takes: RELATIVE }],
    ["hLine", { needs: ["length"] }],
    ["vLine", { needs: ["length"] }],
    ["polarLine", { needs: ["length", "angle"] }],
    ["tangentLine", { needs: ["length"] }],
    ["threePointArc", { needs: ["through", "to"], takes: RELATIVE }],
    ["tangentArc", { needs: ["to"], takes: RELATIVE }],
    ["sagittaArc", { needs: ["to", "sagitta"], takes: RELATIVE }],
    ["bulgeArc", { needs: ["to", "bulge"], takes: RELATIVE }],
    ["quadratic", { needs: ["control", "to"], takes: RELATIVE }],
    ["cubic", { needs: ["control1", "control2", "to"], takes: RELATIVE }],
    ["filletCorner", { needs: ["radius"] }],
    ["chamferCorner", { needs: ["distance"] }],
    ["close", { needs: [] }],
    ["circle", { needs: ["centre", "radius"], isAlone: true }],
    ["gear", { needs: ["centre", "module", "teeth"], takes: ["internal", ...GEAR_NUMBERS], isAlone: true }],
    ["rack", { needs: ["start", "module", "teeth"], takes: ["angle", ...RACK_NUMBERS], isAlone: true }],
]);

const TOOTHED_PARTS: ReadonlyMap<unknown, readonly string[]> = new Map([["gear", ["tip", "flank", "root"]], ["rack", ["tip", "flank", "root", "back", "side"]]]);
const POINTS = new Set(["to", "through", "control", "control1", "control2", "centre", "start"]);
const SWITCHES = new Set(["internal", "relative"]);

export const checkPoint = twoNumbers("a point of a sketch is two numbers or expressions, X and Y");

function checkSketchStart(start: unknown, path: string, known: KnownNames): void {
    if (!Array.isArray(start) || start.length !== DIMENSIONS) {
        checkPoint(start, path, known);
        return;
    }
    checkPoint(start.slice(0, 2), path, known);
    checkNumber(start[2], pointer(path, 2), known);
}

function checkRingGear(command: Record<string, unknown>, path: string): void {
    const internal = command["internal"];
    if (internal !== undefined && typeof internal !== "boolean") {
        throw new DesignProblem(pointer(path, "internal"), "internal is true for the teeth of a ring gear, or false");
    }
    if (internal === true && command["profileShift"] !== undefined) {
        throw new DesignProblem(pointer(path, "profileShift"), "a ring gear's teeth take no profileShift");
    }
}

export function commandNames(command: Record<string, unknown>, id: string): string[] {
    const parts = TOOTHED_PARTS.get(command["type"]);
    return parts === undefined ? [id] : parts.map(part => `${id}.${part}`);
}

export const isFreeId = (id: unknown, taken: ReadonlySet<string>, namesOf: (id: string) => readonly string[] = own => [own]): id is string =>
    typeof id === "string" && NAME_ID.test(id) && !taken.has(id) && !namesOf(id).some(name => taken.has(name)) && ![...taken].some(name => name.startsWith(`${id}.`));

function checkCommand(command: unknown, path: string, isAmongOthers: boolean, known: KnownNames): Record<string, unknown> {
    if (!isRecord(command) || typeof command["type"] !== "string") {
        throw new DesignProblem(path, "a pen command is an object with a type");
    }
    const { type } = command;
    const keys = PEN_COMMANDS.get(type);
    if (keys === undefined) {
        throw new DesignProblem(pointer(path, "type"), `${JSON.stringify(type)} is not a sketch command`);
    }
    const { needs, takes = [], isAlone = false } = keys;
    if (isAlone && isAmongOthers) {
        throw new DesignProblem(path, `a ${type} is a loop by itself: give it a pen or a loop of its own`);
    }
    checkKeys(command, ["type", ...needs, ...takes, "id"], path, false);
    const missing = needs.find(key => command[key] === undefined);
    if (missing !== undefined) {
        throw new DesignProblem(pointer(path, missing), `a ${type} needs ${needs.join(", ")}`);
    }
    if (type === "gear") {
        checkRingGear(command, path);
    }
    if (command["relative"] !== undefined && typeof command["relative"] !== "boolean") {
        throw new DesignProblem(pointer(path, "relative"), "relative is true for points counted from where the pen stands, or false");
    }
    for (const key of [...needs, ...takes].filter(name => !SWITCHES.has(name) && command[name] !== undefined)) {
        (POINTS.has(key) ? checkPoint : checkNumber)(command[key], pointer(path, key), known);
    }
    return command;
}

export function checkPen(value: unknown, path: string, known: KnownNames, ids = new Set<string>()): Set<string> {
    if (!Array.isArray(value) || (value.length === 0 && known.isBeingDrawn !== true)) {
        throw new DesignProblem(path, "pen is a list of sketch commands");
    }
    value.forEach((written: unknown, index) => {
        const command = checkCommand(written, pointer(path, index), value.length > 1, known);
        const id = command["id"];
        if (id !== undefined && id !== "") {
            if (!isFreeId(id, ids, own => commandNames(command, own))) {
                throw new DesignProblem(pointer(path, index, "id"), "command ids are distinct, start with a letter or _ and hold letters, digits, _ and -");
            }
            commandNames(command, id).forEach(name => ids.add(name));
        }
    });
    return ids;
}

/** Checks what a sketch feature draws, its outline or its loops, and gives the names its commands are known by. */
export function checkDrawing(feature: Record<string, unknown>, path: string, known: KnownNames): Set<string> {
    if (feature["loops"] !== undefined) {
        return checkLoops(feature, path, known);
    }
    if (feature["start"] !== undefined) {
        checkSketchStart(feature["start"], pointer(path, "start"), known);
    }
    const pen = feature["pen"];
    return pen === undefined || (Array.isArray(pen) && pen.length === 0) ? new Set() : checkPen(pen, pointer(path, "pen"), known);
}

function checkLoops(feature: Record<string, unknown>, path: string, known: KnownNames): Set<string> {
    for (const key of ["pen", "start"]) {
        if (feature[key] !== undefined) {
            throw new DesignProblem(pointer(path, key), `a sketch draws with pen or with loops: give ${key} inside each loop`);
        }
    }
    if (feature["face"] === false) {
        throw new DesignProblem(pointer(path, "face"), "loops are closed outlines that make faces, so a sketch with loops is a face");
    }
    const loops = feature["loops"];
    if (!Array.isArray(loops) || (loops.length === 0 && known.isBeingDrawn !== true)) {
        throw new DesignProblem(pointer(path, "loops"), "loops is a list of { start?, pen }, closed outlines in any order");
    }
    const ids = new Set<string>();
    loops.forEach((loop: unknown, index) => {
        checkLoop(loop, pointer(path, "loops", index), known, ids);
    });
    return ids;
}

function checkLoop(value: unknown, path: string, known: KnownNames, ids: Set<string>): void {
    const loop = checkObject(value, ["start", "pen"], path, false, "a loop { start?, pen }");
    if (loop["start"] !== undefined) {
        checkPoint(loop["start"], pointer(path, "start"), known);
    }
    checkPen(loop["pen"], pointer(path, "pen"), known, ids);
}

export function checkGuides(guides: unknown, path: string, known: KnownNames, drawn: ReadonlySet<string>): Set<string> {
    if (!Array.isArray(guides) || (guides.length === 0 && known.isBeingDrawn !== true)) {
        throw new DesignProblem(path, "guides is a list of { start?, pen }, helper lines for the constraints");
    }
    const ids = new Set(drawn);
    guides.forEach((guide: unknown, index) => {
        checkLoop(guide, pointer(path, index), known, ids);
    });
    return ids;
}

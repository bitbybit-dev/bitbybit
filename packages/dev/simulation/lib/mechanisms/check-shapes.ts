import type { Base } from "@bitbybit-dev/base";
import { isFiniteNumber, isRecord } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import { QUARTER_TURN } from "../kinematics/kinematics.constants";
import { checkAbove, checkColor, checkFields, checkFrame, checkNumbers, checkSwitch, checkWithin, isName, recordsOf, say, within } from "./check-values";
import type { Fields, Issues, Room } from "./mechanism-types";
import { BODY_FIELDS, FEWEST_SIDES, MOST_SEGMENTS, MOST_TWIST_PIECES, QUARTER_SEGMENTS, TRIPLE } from "./mechanisms.constants";

const SIDES: Room = [FEWEST_SIDES, MOST_SEGMENTS];
const CORNER_PIECES: Room = [1, MOST_SEGMENTS];

const isWholeWithin = (value: unknown, [least, most]: Room): value is number => Number.isSafeInteger(value) && Number(value) >= least && Number(value) <= most;

const checkProfile = (issues: Issues, { profile }: Fields, path: string): void => {
    const place = within(path, "profile");
    const found = base.polyline.checkOutline2d({ outline: profile as Base.Point2[] });
    found.forEach(({ message }) => { say(issues, place, message); });
    if (found.length === 0 && (profile as Base.Point2[]).some(([distance]) => distance < 0)) {
        say(issues, place, "holds a point with a distance from the axis below 0");
    }
};

const checkOutlines = (issues: Issues, { outline, holes, cornerRadius, segments, scales }: Fields, path: string): void => {
    const rounding = isFiniteNumber(cornerRadius) && cornerRadius > 0 ? { cornerRadius } : {};
    const pieces = isWholeWithin(segments, CORNER_PIECES) ? { segments } : {};
    base.polyline.checkOutline2d({ outline: outline as Base.Point2[], holes: holes as Base.Point2[][] | undefined, scales: scales as Base.Point2[] | undefined, ...rounding, ...pieces })
        .forEach(({ path: place, message }) => { say(issues, within(path, place), message); });
};

const checkSegments = (issues: Issues, segments: unknown, room: Room, path: string): void => {
    if (segments !== undefined && !isWholeWithin(segments, room)) {
        say(issues, within(path, "segments"), `must be a whole number from ${room[0]} to ${room[1]}`);
    }
};

const checkTwist = (issues: Issues, { twist, segments = QUARTER_SEGMENTS }: Fields, path: string): void => {
    checkNumbers(issues, { twist }, ["twist"], path);
    if (isFiniteNumber(twist) && isWholeWithin(segments, CORNER_PIECES) && Math.abs(twist) / QUARTER_TURN * segments > MOST_TWIST_PIECES) {
        say(issues, within(path, "twist"), `takes more than ${MOST_TWIST_PIECES} pieces, \`segments\` for each quarter turn: turn it less, or give fewer \`segments\``);
    }
};

const listIn = (mesh: unknown, name: "positions" | "indices"): readonly unknown[] => (isRecord(mesh) && Array.isArray(mesh[name]) ? mesh[name] : []);

const areFinite = (numbers: readonly unknown[]): boolean => {
    for (let at = 0; at < numbers.length; at++) {
        if (!Number.isFinite(numbers[at])) {
            return false;
        }
    }
    return true;
};

const arePoints = (indices: readonly unknown[], points: number): boolean => {
    for (let at = 0; at < indices.length; at++) {
        const index = indices[at];
        if (!(typeof index === "number" && index >= 0 && index < points && Number.isInteger(index))) {
            return false;
        }
    }
    return true;
};

const isMesh = (mesh: unknown): boolean => {
    const [positions, indices] = [listIn(mesh, "positions"), listIn(mesh, "indices")];
    const points = positions.length / TRIPLE;
    return Number.isInteger(points) && indices.length > 0 && indices.length % TRIPLE === 0 && areFinite(positions) && arePoints(indices, points);
};

const checkMesh = (issues: Issues, { mesh }: Fields, path: string): void => {
    if (!isMesh(mesh)) {
        say(issues, within(path, "mesh"), "must hold `positions` as finite numbers, three for each point, and `indices` as point numbers, three for each of its triangles, one at least");
    }
};

const CHECKED_BODIES: Readonly<Record<Simulation.ShapeBody["type"], (issues: Issues, body: Fields, path: string) => void>> = {
    revolved: (issues, body, path) => {
        checkProfile(issues, body, path);
        checkSegments(issues, body["segments"], SIDES, path);
    },
    extruded: (issues, body, path) => {
        checkOutlines(issues, body, path);
        checkAbove(issues, body["depth"], within(path, "depth"));
        checkSegments(issues, body["segments"], CORNER_PIECES, path);
        checkTwist(issues, body, path);
    },
    mesh: checkMesh,
};

const isBodyType = (type: unknown): type is Simulation.ShapeBody["type"] => Object.keys(CHECKED_BODIES).some(known => known === type);

const checkBody = (issues: Issues, body: Fields, path: string): void => {
    const { type, color, frames } = body;
    if (!isBodyType(type)) {
        say(issues, within(path, "type"), "must be `revolved`, `extruded` or `mesh`");
        return;
    }
    checkFields(issues, body, BODY_FIELDS[type], path, type === "mesh" ? "a body given by its triangles" : `a body that is ${type}`);
    CHECKED_BODIES[type](issues, body, path);
    checkWithin(issues, body, ["cornerRadius", "rounding"], [0, Infinity], path);
    checkWithin(issues, body, ["metallic", "roughness"], [0, 1], path);
    checkColor(issues, color, within(path, "color"));
    const places: unknown[] = frames === undefined ? [] : recordsOf(issues, frames, within(path, "frames"), "frames");
    places.forEach((frame, at) => { checkFrame(issues, frame, `${within(path, "frames")}[${at}]`); });
};

const checkSource = (issues: Issues, { file, part, bodies, color }: Fields, path: string): void => {
    checkColor(issues, color, within(path, "color"));
    if (bodies === undefined) {
        if (!isName(file)) {
            say(issues, within(path, "file"), "must be the address of a glb, STL, Collada or OBJ file");
        }
        if (part !== undefined && !isName(part)) {
            say(issues, within(path, "part"), "must name a part of the file, or be left out for the whole of it");
        }
        return;
    }
    for (const name of [["file", file] as const, ["part", part] as const, ["color", color] as const].filter(([, given]) => given !== undefined).map(([given]) => given)) {
        say(issues, within(path, name), "does not apply to a shape with `bodies`: give one or the other");
    }
    const known = recordsOf(issues, bodies, within(path, "bodies"), "bodies");
    if (Array.isArray(bodies) && bodies.length === 0) {
        say(issues, within(path, "bodies"), "must hold at least one body");
    }
    known.forEach((body, at) => { checkBody(issues, body, `${within(path, "bodies")}[${at}]`); });
};

export const checkShape = (issues: Issues, shape: unknown, path: string, noun = "a shape", more: readonly string[] = []): void => {
    if (!isRecord(shape)) {
        say(issues, path, "must be an object with the `file` it is in or the `bodies` it is made of, and the `frame` it stands at");
        return;
    }
    checkFields(issues, shape, ["file", "part", "color", "bodies", "frame", "scale", "mirrored", ...more], path, noun);
    checkSource(issues, shape, path);
    checkFrame(issues, shape["frame"], within(path, "frame"));
    checkSwitch(issues, shape, "mirrored", path);
    if (shape["scale"] !== undefined) {
        checkAbove(issues, shape["scale"], within(path, "scale"));
    }
};

export const checkAddOn = (issues: Issues, addOn: Fields, path: string): void => {
    checkShape(issues, addOn, path, "an add-on", ["name", "piece"]);
    checkSwitch(issues, addOn, "piece", path);
    if (!isName(addOn["name"])) {
        say(issues, within(path, "name"), "must be a name");
    }
};

export const shapeIssues = (shape: Simulation.LinkShape): Issues => {
    const issues: Issues = [];
    checkShape(issues, shape, "");
    return issues;
};

export const addOnIssues = (addOn: Simulation.LinkAddOn): Issues => {
    const issues: Issues = [];
    checkAddOn(issues, { ...addOn }, "");
    return issues;
};

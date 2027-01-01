import { isRecord } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { mechanismIssues } from "../mechanisms/check";
import { checkFields, checkNamesOnce, checkVersion, isName, recordsOf, refuseIssues, say, within } from "../mechanisms/check-values";
import { compiledSound } from "../mechanisms/compile";
import type { Fields, Issues } from "../mechanisms/mechanism-types";
import { TOOL_POINTS } from "../mechanisms/mechanisms.constants";
import { areFitting, looseLinks, movedLinks } from "../mechanisms/moved";
import { quoted } from "../mechanisms/wording";
import { MOUNT, SEAT, TOOL_POINT } from "../tools/tools.constants";
import type { CellPiece, CellPieces, CellPlace, Stands } from "./cell-types";
import { FIRST_PLACE, GRIP, HANDS, NAME_END } from "./cells.constants";

type Connector = Simulation.MechanismConnector;
type Meeting = Readonly<Partial<Record<"on" | "place" | "by", unknown>>>;

const NOT_FOR_OTHERS: ReadonlySet<string> = new Set([MOUNT, SEAT, GRIP]);

const connectorsOf = ({ mechanism: { connectors = [] } }: Pick<CellPiece, "mechanism">): readonly Connector[] => connectors;

export const connectorIn = (piece: Pick<CellPiece, "mechanism">, name: string | undefined): Connector | undefined => connectorsOf(piece).find(({ name: own }) => own === name);

const firstOf = (piece: CellPiece, names: readonly string[]): string | undefined => names.find(name => connectorIn(piece, name) !== undefined);

const isHolding = ({ fingers, holds }: Connector): boolean => fingers !== undefined || holds === true;

const isOnlyWorking = (connector: Connector): boolean => connector.name === TOOL_POINT && !isHolding(connector);

export const handOf = (piece: CellPiece): string | undefined => {
    const hand = connectorIn(piece, firstOf(piece, HANDS));
    return hand === undefined || isOnlyWorking(hand) ? undefined : hand.name;
};

export const pointOf = (piece: CellPiece): string | undefined => firstOf(piece, TOOL_POINTS);

export const heldBy = (piece: CellPiece): string | undefined => firstOf(piece, [GRIP, MOUNT]);

const standsBy = (piece: CellPiece, place: Connector): string | undefined =>
    (place.sideways === true ? firstOf(piece, [SEAT, MOUNT]) : isHolding(place) || HANDS.some(name => name === place.name) ? heldBy(piece) : firstOf(piece, [MOUNT]));

export const placeOn = (piece: CellPiece): string | undefined => {
    const places = connectorsOf(piece).filter(({ name }) => !NOT_FOR_OTHERS.has(name));
    return places.length === 1 ? places[0]!.name : firstOf(piece, [FIRST_PLACE]);
};

const listed = (names: readonly string[]): string => (names.length === 0 ? "none" : quoted(names));

const shownName = (value: unknown): string => (typeof value === "string" ? value : typeof value);

export const pieceNamed = (issues: Issues, pieces: CellPieces, name: unknown, path: string): CellPiece | undefined => {
    const piece = isName(name) ? pieces.get(name) : undefined;
    if (piece === undefined) {
        say(issues, path, `names \`${shownName(name)}\`, which is no object of the cell: it has ${listed([...pieces.keys()])}`);
    }
    return piece;
};

export const connectorAsked = (issues: Issues, piece: CellPiece, asked: unknown, usual: string | undefined, path: string): Connector | undefined => {
    const name = asked ?? usual;
    const found = isName(name) ? connectorIn(piece, name) : undefined;
    if (found === undefined) {
        const known = listed(connectorsOf(piece).map(({ name: own }) => own));
        say(issues, path, asked === undefined ? `is left out, and \`${piece.name}\` has no usual one: name one of its connectors, ${known}` : `names \`${shownName(asked)}\`, which is no connector of \`${piece.name}\`: it has ${known}`);
    }
    return found;
};

export const stillConnector = (issues: Issues, piece: CellPiece, asked: unknown, usual: string | undefined, path: string): Connector | undefined => {
    const found = connectorAsked(issues, piece, asked, usual, path);
    if (found !== undefined && movedLinks(piece.mechanism).has(found.link) && !looseLinks(piece.mechanism).has(found.link)) {
        say(issues, path, `names \`${found.name}\`, which is on \`${found.link}\`, a link of \`${piece.name}\` that moves; choose a connector on one that stands still`);
        return undefined;
    }
    return found;
};

export const canHold = (issues: Issues, connector: Connector, holder: string, path: string): boolean => {
    if (isOnlyWorking(connector)) {
        say(issues, path, `is \`${connector.name}\` of \`${holder}\`, which works on things and holds none: only a \`${TOOL_POINT}\` with \`fingers\` or \`holds\` does`);
        return false;
    }
    return true;
};

export const sayUnfit = (issues: Issues, path: string, { name, fits }: Connector, by: Connector, holder: string, held: string): void => {
    say(issues, path, `does not fit: \`${by.name}\` of \`${held}\` fits ${by.fits === undefined ? "nothing by name" : `\`${by.fits}\``}, and \`${name}\` of \`${holder}\` ${fits === undefined ? "nothing by name" : `\`${fits}\``}`);
};

export const isCarriedBy = (stands: Stands, name: string, carrier: string): boolean => {
    for (let at: string | undefined = name; at !== undefined; at = stands.get(at)?.on) {
        if (at === carrier) {
            return true;
        }
    }
    return false;
};

export const standAsked = (issues: Issues, pieces: CellPieces, piece: CellPiece, { on, place, by }: Meeting, path: string): CellPlace | undefined => {
    const holder = pieceNamed(issues, pieces, on, within(path, "on"));
    if (holder === undefined) {
        return undefined;
    }
    const at = connectorAsked(issues, holder, place, placeOn(holder), within(path, "place"));
    if (at === undefined || !canHold(issues, at, holder.name, within(path, "place"))) {
        return undefined;
    }
    const own = stillConnector(issues, piece, by, standsBy(piece, at), within(path, "by"));
    if (own === undefined) {
        return undefined;
    }
    if (!areFitting(at, own)) {
        sayUnfit(issues, within(path, "place"), at, own, holder.name, piece.name);
    }
    return { on: holder.name, place: at.name, by: own.name };
};

export const isFree = (issues: Issues, stands: Stands, name: string, { on, place }: CellPlace, path: string): boolean => {
    if (isCarriedBy(stands, on, name)) {
        say(issues, within(path, "on"), on === name ? "names the object itself" : `names \`${on}\`, which stands on \`${name}\` itself`);
        return false;
    }
    const [other] = [...stands].find(([held, stand]) => held !== name && stand.on === on && stand.place === place) ?? [];
    if (other !== undefined) {
        say(issues, within(path, "place"), `is taken: \`${other}\` is at \`${place}\` of \`${on}\``);
    }
    return other === undefined;
};

export const checkObjectName = (issues: Issues, name: unknown, path: string): void => {
    if (!isName(name)) {
        say(issues, path, "must be a name");
    } else if (name.includes(NAME_END)) {
        say(issues, path, `must not hold \`${NAME_END}\`, which stands between an object and its links`);
    }
};

const pieceOf = (issues: Issues, { name, mechanism }: Fields, path: string): CellPiece[] => {
    checkObjectName(issues, name, within(path, "name"));
    const own = mechanismIssues(mechanism);
    own.forEach(issue => { say(issues, `${path}.mechanism${issue.path === "" || issue.path.startsWith("[") ? "" : "."}${issue.path}`, issue.message); });
    const sound = mechanism as Simulation.Mechanism;
    return own.length > 0 || !isName(name) ? [] : [{ name, mechanism: sound, own: compiledSound(sound), starts: undefined }];
};

const checkUnits = (issues: Issues, pieces: readonly CellPiece[]): void => {
    const units = new Set(pieces.flatMap(({ mechanism: { unit } }) => unit ?? []));
    if (units.size > 1) {
        say(issues, "objects", `are in different units, ${[...units].join(" and ")}; \`cells.create\` converts them to one`);
    }
};

export const cellPieces = (cell: unknown, property = "cell"): CellPieces => {
    const issues: Issues = [];
    if (!isRecord(cell)) {
        refuseIssues([{ path: "", message: "must be a cell as `cells.create` returns it, with a list of `objects`" }], property);
        return new Map();
    }
    checkVersion(issues, cell);
    checkFields(issues, cell, ["schemaVersion", "objects"], "", "a cell");
    const objects = recordsOf(issues, cell["objects"], "objects", "objects");
    checkNamesOnce(issues, objects, "objects", "object");
    objects.forEach((object, at) => { checkFields(issues, object, ["name", "mechanism", "on", "place", "by"], `objects[${at}]`, "an object of a cell"); });
    const read = objects.flatMap((object, at) => pieceOf(issues, object, `objects[${at}]`));
    if (objects.length === 0 && issues.length === 0) {
        say(issues, "objects", "is empty; a cell has at least one object");
    }
    checkUnits(issues, read);
    refuseIssues(issues, property);
    const pieces = new Map(read.map(piece => [piece.name, piece]));
    const stands = new Map<string, CellPlace>();
    objects.forEach((object, at) => {
        const path = `objects[${at}]`;
        const piece = pieces.get(String(object["name"]))!;
        if (object["on"] === undefined) {
            ["place", "by"].filter(field => object[field] !== undefined).forEach(field => { say(issues, within(path, field), "needs `on`, the object it stands on"); });
            return;
        }
        const stand = standAsked(issues, pieces, piece, object, path);
        if (stand !== undefined && isFree(issues, stands, piece.name, stand, path)) {
            stands.set(piece.name, stand);
        }
    });
    refuseIssues(issues, property);
    return new Map(read.map(piece => [piece.name, { ...piece, starts: stands.get(piece.name) }]));
};

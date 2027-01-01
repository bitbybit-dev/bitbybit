import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../../api/inputs/simulation-inputs";
import { placeAfter, placedPoint, turnedBy } from "../../kinematics/geometry";
import type { LinkPlace } from "../../kinematics/kinematics-types";
import { frameAt, FRONT, UP } from "../robot-frames";
import type { FilesAsked, PiecesUsed, ReadPiece, UrdfFile, UrdfLink, UrdfPiece } from "./urdf-types";
import { READ_FILES, SAME_SCALE } from "./urdf.constants";
import { OWN_FRAME } from "../../mechanisms/mechanisms.constants";

type Vec3 = Base.Vector3;
type LinkShape = Simulation.LinkShape;

const PACKAGE = /^(?:package|model):\/\//;
const ADDRESS = /^(?:https?|bitbybit|blob|data):/;
const WEB = /^https?:/;
const BESIDE_THE_FOLDER = /^(?:\.\.\/)+/;
const ON_ONE_COMPUTER = /^(?:\/|[a-z]+:)/i;
const SKIPPED = /[\t\n\r]/g;
const DOT = /%(?:25)*2e/gi;
const INTO_THE_FOLDER = /^(?:\.?[\\/]|[\t\n\r])+/;
const BETWEEN_FOLDERS = /[\\/]|%(?:25)*(?:2f|5c)/i;
const UPRIGHT_FILE = ".glb";

const endOf = (file: string): string => READ_FILES.find(end => file.toLowerCase().split(/[?#]/, 1)[0]!.endsWith(end)) ?? "";

const addressOf = (written: string, folder: string | undefined): string | undefined => {
    if (ADDRESS.test(written)) {
        return written;
    }
    return folder === undefined ? undefined : `${folder.replace(/\/+$/, "")}/${written.replace(PACKAGE, "").replace(INTO_THE_FOLDER, "")}`;
};

const leavesFolder = (written: string): boolean => {
    let deep = 0;
    return written.replace(PACKAGE.test(written) ? PACKAGE : BESIDE_THE_FOLDER, "").replace(SKIPPED, "").replace(DOT, ".").split(BETWEEN_FOLDERS).some(part => {
        deep += part === ".." ? -1 : part === "." || part === "" ? 0 : 1;
        return deep < 0;
    });
};

const troubleWith = ({ written, scale }: UrdfFile): string | undefined => {
    const [most, least] = [Math.max(...scale.map(Math.abs)), Math.min(...scale.map(Math.abs))];
    if (endOf(written) === "" && !written.startsWith("data:") && !written.startsWith("blob:")) {
        return `\`${written}\` is none of the files that are read: ${READ_FILES.join(", ")}`;
    }
    if (!ADDRESS.test(written) && ON_ONE_COMPUTER.test(written.replace(PACKAGE, ""))) {
        return `\`${written}\` is a place on one computer; write it from the folder of the robot, or as a web address`;
    }
    if (!ADDRESS.test(written) && leavesFolder(written)) {
        return `\`${written}\` leads out of the folder of the robot; write it from that folder, or as a web address`;
    }
    if (!(least > 0) || most - least > most * SAME_SCALE) {
        return `\`${written}\` is scaled by ${scale.join(", ")}, and only one scale for all directions is read`;
    }
    return undefined;
};

const signed = (vector: Vec3, scale: Vec3): Vec3 => vector.map((along, axis) => (along === 0 ? 0 : along * Math.sign(scale[axis]!))) as Vec3;

const fileShape = (file: string, { written, scale }: UrdfFile, { turn, move }: LinkPlace, color: string | undefined): LinkShape => {
    const [up, front]: [Vec3, Vec3] = [endOf(written) === UPRIGHT_FILE ? [0, 1, 0] : UP, FRONT];
    const size = Math.abs(scale[0]);
    return {
        file, frame: frameAt(move, turnedBy(turn, signed(up, scale)), turnedBy(turn, signed(front, scale))),
        ...(size === 1 ? {} : { scale: size }), ...(scale.filter(along => along < 0).length % 2 === 0 ? {} : { mirrored: true }), ...(color === undefined ? {} : { color }),
    };
};

const bodyAt = (body: Simulation.ShapeBody, place: LinkPlace, color: string | undefined): Simulation.ShapeBody => ({
    ...body, ...(color === undefined ? {} : { color }),
    frames: (body.frames ?? [OWN_FRAME]).map(({ origin, normal, direction = FRONT }) => frameAt(placedPoint(place, origin), turnedBy(place.turn, normal), turnedBy(place.turn, direction))),
});

export const bodiesOf = (pieces: readonly UrdfPiece[]): Simulation.ShapeBody[] => pieces.flatMap(({ place, body }) => (body === undefined ? [] : [bodyAt(body, place, undefined)]));

const readPiece = ({ place, color, file, body }: UrdfPiece, link: LinkPlace, folder: string | undefined): ReadPiece => {
    if (body !== undefined || file === undefined) {
        return { body: body === undefined ? undefined : bodyAt(body, place, color) };
    }
    const address = troubleWith(file) === undefined ? addressOf(file.written, folder) : undefined;
    return address === undefined ? {} : { shape: fileShape(address, file, placeAfter(link, place), color) };
};

export const frameOfPlace = ({ turn, move }: LinkPlace): Base.Frame => frameAt(move, turnedBy(turn, UP), turnedBy(turn, FRONT));

const seen = (pieces: readonly UrdfPiece[]): UrdfPiece[] => pieces.filter(({ isHidden }) => !isHidden);

const usedPieces = ({ visuals, collisions }: UrdfLink, isRead: (piece: UrdfPiece) => boolean): PiecesUsed => {
    const [shown, spare] = [seen(visuals), seen(collisions)];
    const isWhole = (pieces: readonly UrdfPiece[]): boolean => pieces.every(isRead);
    const isShown = isWhole(shown) ? visuals.length > 0 : shown.some(isRead) && !(spare.length > 0 && isWhole(spare));
    const pieces = isShown ? shown : spare;
    return { pieces, left: isShown ? [] : shown, isPart: pieces.some(isRead) && !isWhole(pieces) };
};

const piecesOf = (link: UrdfLink, place: LinkPlace, folder: string | undefined): ReadPiece[] => {
    const read = new Map([...link.visuals, ...link.collisions].map(piece => [piece, readPiece(piece, place, folder)]));
    return usedPieces(link, piece => read.get(piece)!.shape !== undefined || read.get(piece)!.body !== undefined).pieces.map(piece => read.get(piece)!);
};

export const shapesOf = (link: UrdfLink, place: LinkPlace, folder: string | undefined): Pick<Simulation.MechanismLink, "shape" | "addOns"> => {
    const pieces = piecesOf(link, place, folder);
    const bodies = pieces.flatMap(({ body }) => body ?? []);
    const [shape, ...more] = [...pieces.flatMap(({ shape: own }) => own ?? []), ...(bodies.length === 0 ? [] : [{ bodies, frame: frameOfPlace(place) }])];
    return { ...(shape === undefined ? {} : { shape }), ...(more.length === 0 ? {} : { addOns: more.map((own, at) => ({ ...own, name: `${link.name} ${at + 2}`, piece: true })) }) };
};

const isReadable = ({ body, file }: UrdfPiece): boolean => body !== undefined || (file !== undefined && troubleWith(file) === undefined);

const writtenIn = (pieces: readonly UrdfPiece[]): string[] => [...new Set(pieces.filter(isReadable).flatMap(({ file }) => file?.written ?? []))];

export const filesOf = (links: readonly UrdfLink[]): FilesAsked => {
    const used = links.map(link => ({ link, ...usedPieces(link, isReadable) }));
    const files = writtenIn(used.flatMap(({ pieces }) => pieces));
    const troubles = used.flatMap(({ left, pieces }) => [...left, ...pieces]).flatMap(({ file }) => (file === undefined ? [] : troubleWith(file) ?? []));
    const notes = [
        ...new Set(troubles), ...files.filter(written => WEB.test(written)).map(written => `\`${written}\` comes from its own web address, not from the folder of the robot`),
        ...used.filter(({ isPart }) => isPart).map(({ link }) => `\`link "${link.name}"\` is read only in part: what is missing is neither drawn nor checked for collisions`),
    ];
    return { files, notes: notes.map(note => `${note}.`) };
};

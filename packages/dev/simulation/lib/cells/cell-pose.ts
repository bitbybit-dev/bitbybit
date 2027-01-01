import { isFiniteNumber, isRecord } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, placeBringing, placedAxes } from "../kinematics/geometry";
import type { Axes } from "../kinematics/kinematics-types";
import { linkPlace, movedPlacement } from "../kinematics/tree";
import { checkAbove, checkFields, checkVersion, isName, recordsOf, refuseIssues, say, within } from "../mechanisms/check-values";
import type { ClosedMechanism, Fields, Issues } from "../mechanisms/mechanism-types";
import { closedAt, poseAt } from "../mechanisms/posed";
import { hurriedMessage } from "../mechanisms/wording";
import { hurriedJoints, withHurried } from "../motion/hurry";
import { motionIssues, valuesAt } from "../motion/motion-at";
import type { CellMoment, CellPiece, CellPieces, CellPlace, PlayedPose, Stands } from "./cell-types";
import { NAME_END } from "./cells.constants";
import { heldAt } from "./held";
import { connectorIn, isFree, pieceNamed, standAsked } from "./pieces";

export const nameIn = (piece: string, name: string): string => `${piece}${NAME_END}${name}`;

export const startOf = (pieces: CellPieces): CellMoment => ({
    stands: new Map([...pieces.values()].flatMap(({ name, starts }) => (starts === undefined ? [] : [[name, starts]]))),
    values: new Map([...pieces.values()].map(({ name, own }) => [name, own.values.map(({ modelled }) => modelled)])),
});

export const ownAxes = ({ own }: CellPiece, connector: string): Axes => own.connectors.find(({ name }) => name === connector)!.axes;

export const axesAt = ({ own }: CellPiece, { placement }: ClosedMechanism, connector: string): Axes => {
    const { link, axes } = own.connectors.find(({ name }) => name === connector)!;
    return placedAxes(linkPlace(placement, link), axes);
};

export const placedPieces = (pieces: CellPieces, { stands, values }: CellMoment): ReadonlyMap<string, ClosedMechanism> => {
    const placed = new Map<string, ClosedMechanism>();
    const placedAs = (piece: CellPiece): ClosedMechanism => {
        const known = placed.get(piece.name);
        if (known !== undefined) {
            return known;
        }
        const closed = closedAt(piece.own, values.get(piece.name)!);
        const stand = stands.get(piece.name);
        const holder = stand === undefined ? undefined : pieces.get(stand.on)!;
        const standing = stand === undefined || holder === undefined ? closed : {
            ...closed, placement: movedPlacement(closed.placement, placeBringing(ownAxes(piece, stand.by), heldAt(axesAt(holder, placedAs(holder), stand.place), connectorIn(holder, stand.place)!, connectorIn(piece, stand.by)!))),
        };
        placed.set(piece.name, standing);
        return standing;
    };
    pieces.forEach(placedAs);
    return placed;
};

const averageLink = (poses: readonly Simulation.MechanismPose[]): number => {
    const moving = poses.filter(({ values }) => values.length > 0);
    const counted = moving.length === 0 ? poses : moving;
    const together = base.vector.sum({ vector: counted.map(({ linkLength, links }) => linkLength * links.length) });
    return together / base.vector.sum({ vector: counted.map(({ links }) => links.length) }) || 1;
};

export const cellPoseAt = (pieces: CellPieces, moment: CellMoment): Simulation.CellPose => {
    const placed = placedPieces(pieces, moment);
    const unit = [...pieces.values()].map(({ own }) => own.unit).find(own => own !== undefined);
    const poses = [...pieces.values()].map(piece => ({ name: piece.name, pose: poseAt(piece.own, placed.get(piece.name)!) }));
    return {
        values: poses.flatMap(({ pose }) => pose.values),
        closed: poses.every(({ pose }) => pose.closed),
        linkLength: averageLink(poses.map(({ pose }) => pose)),
        ...(unit === undefined ? {} : { unit }),
        links: poses.flatMap(({ name, pose }) => pose.links.map(link => ({ ...link, link: nameIn(name, link.link) }))),
        connectors: poses.flatMap(({ name, pose }) => pose.connectors.map(({ fingers, ...connector }) => ({ ...connector, name: nameIn(name, connector.name), link: nameIn(name, connector.link), ...(fingers === undefined ? {} : { fingers: nameIn(name, fingers) }) }))),
        joints: poses.flatMap(({ name, pose }) => pose.joints.map(({ parent, ...joint }) => ({ ...joint, name: nameIn(name, joint.name), ...(parent === undefined ? {} : { parent: nameIn(name, parent) }), child: nameIn(name, joint.child) }))),
        objects: poses.map(({ name }) => {
            const passing = moment.passing?.get(name);
            return { name, ...moment.stands.get(name), ...(passing === undefined ? {} : { passing }) };
        }),
    };
};

const HANDOVER_NAMES = ["object", "on", "place", "by"];

const checkWay = (issues: Issues, { time, begins = time, ends = time }: Fields, path: string): void => {
    if (!isFiniteNumber(begins) || begins < 0 || begins > Number(time)) {
        say(issues, within(path, "begins"), "must be a number of seconds, 0 or more and not after `time`");
    }
    if (!isFiniteNumber(ends) || ends < Number(time)) {
        say(issues, within(path, "ends"), "must be a number of seconds, not before `time`");
    }
};

const checkHandovers = (issues: Issues, pieces: CellPieces, { handovers, seconds }: Fields): void => {
    const stands = new Map(startOf(pieces).stands);
    let last = 0;
    recordsOf(issues, handovers, "handovers", "handovers").forEach((handover, at) => {
        const path = `handovers[${at}]`;
        const { time, object } = handover;
        checkFields(issues, handover, ["time", "begins", "ends", ...HANDOVER_NAMES], path, "a handover");
        if (!isFiniteNumber(time) || time < 0) {
            say(issues, within(path, "time"), "must be a number of seconds, 0 or more");
        } else if (time < last) {
            say(issues, within(path, "time"), "is before the handover ahead of it; they stand in the order they happen");
        } else if (isFiniteNumber(seconds) && time > seconds) {
            say(issues, within(path, "time"), "is after the motion's end");
        } else {
            last = time;
            checkWay(issues, handover, path);
        }
        const unnamed = HANDOVER_NAMES.filter(name => !isName(handover[name]));
        unnamed.forEach(name => { say(issues, within(path, name), "must be a name"); });
        if (unnamed.length > 0) {
            return;
        }
        const piece = pieceNamed(issues, pieces, object, `${path}.object`);
        const stand = piece === undefined ? undefined : standAsked(issues, pieces, piece, handover, path);
        if (piece !== undefined && stand !== undefined && isFree(issues, stands, piece.name, stand, path)) {
            stands.set(piece.name, stand);
        }
    });
};

const checkMoves = (issues: Issues, pieces: CellPieces, moves: unknown): void => {
    const moved = new Set<string>();
    recordsOf(issues, moves, "moves", "moves").forEach((move, at) => {
        const path = `moves[${at}]`;
        checkFields(issues, move, ["object", "motion"], path, "a move");
        const piece = pieceNamed(issues, pieces, move["object"], `${path}.object`);
        if (piece === undefined) {
            return;
        }
        if (moved.has(piece.name)) {
            say(issues, `${path}.object`, `is \`${piece.name}\`, which another move moves already`);
        }
        moved.add(piece.name);
        motionIssues(move["motion"] as Simulation.MechanismMotion, piece.own.values.length).forEach(({ path: inside, message }) => { say(issues, `${path}.motion${inside === "" ? "" : `.${inside}`}`, message); });
    });
};

const PROGRAM_FIELDS = ["schemaVersion", "seconds", "moves", "handovers", "starts", "reached", "message", "misses"];

export const refuseWrongMotion = (pieces: CellPieces, motion: unknown): void => {
    const issues: Issues = [];
    if (!isRecord(motion)) {
        say(issues, "", "must be a motion as `cells.program` returns it, with `seconds`, `moves` and `handovers`");
    } else {
        checkVersion(issues, motion);
        checkFields(issues, motion, PROGRAM_FIELDS, "", "a cell's motion");
        checkAbove(issues, motion["seconds"], "seconds");
        checkMoves(issues, pieces, motion["moves"]);
        checkHandovers(issues, pieces, motion);
    }
    refuseIssues(issues, "motion");
};

const placeIn = ({ on, place, by }: Simulation.CellHandover): CellPlace => ({ on, place, by });

const standsAt = (start: Stands, handovers: readonly Simulation.CellHandover[], isPast: (handover: Simulation.CellHandover) => boolean): Stands =>
    new Map([...start, ...handovers.filter(isPast).map((handover): [string, CellPlace] => [handover.object, placeIn(handover)])]);

const passingAt = (start: Stands, handovers: readonly Simulation.CellHandover[], now: number): Stands => new Map(handovers.flatMap((handover, at): [string, CellPlace][] => {
    const { object, time, begins = time, ends = time } = handover;
    const other = now < time ? placeIn(handover) : standsAt(start, handovers.slice(0, at), () => true).get(object);
    return now < begins || now > ends || other === undefined ? [] : [[object, other]];
}));

const timeIn = ({ seconds }: Simulation.CellMotion, time: number, loops: boolean): number => (loops && time > seconds ? base.math.wrap({ number: time, min: 0, max: seconds }) : time);

export const momentAt = (pieces: CellPieces, motion: Simulation.CellMotion | undefined, time: number, loops: boolean): CellMoment => {
    const start = startOf(pieces);
    if (motion === undefined) {
        return start;
    }
    const now = timeIn(motion, time, loops);
    const moved = motion.moves.map(({ object, motion: own }): [string, readonly number[]] => [object, valuesAt(pieces.get(object)!.own.values, own, now)]);
    return { stands: standsAt(start.stands, motion.handovers, ({ time: at }) => at <= now), passing: passingAt(start.stands, motion.handovers, base.math.clamp({ number: now, min: 0, max: motion.seconds })), values: new Map([...start.values, ...moved]) };
};

export const playedAt = (pieces: CellPieces, motion: Simulation.CellMotion | undefined, time: number, loops: boolean): PlayedPose => {
    const hurried = (motion?.moves ?? []).flatMap(({ object, motion: own }) =>
        hurriedJoints(pieces.get(object)!.own.values, own, timeIn(motion!, time, loops)).map(joint => ({ ...joint, joint: nameIn(object, joint.joint) })));
    const pose = cellPoseAt(pieces, momentAt(pieces, motion, time, loops));
    return { pose: withHurried(pose, hurried), message: hurriedMessage(hurried) };
};

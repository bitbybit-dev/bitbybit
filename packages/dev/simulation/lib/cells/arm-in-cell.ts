import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { axesOf, frameOf, placedAxes } from "../kinematics/geometry";
import { GROUND } from "../kinematics/kinematics.constants";
import { linkPlace } from "../kinematics/tree";
import type { ClosedMechanism } from "../mechanisms/mechanism-types";
import { mountedMechanism, movedMechanism } from "../mechanisms/moved";
import { FORMAT_VERSION, OWN_FRAME } from "../mechanisms/mechanisms.constants";
import type { ArmInCell, CellPiece, CellPieces, Stands } from "./cell-types";
import { nameIn } from "./cell-pose";
import { heldAt } from "./held";
import { connectorIn, handOf } from "./pieces";

type Mechanism = Simulation.Mechanism;

export const heldFrom = (pieces: CellPieces, stands: Stands, robot: CellPiece): CellPiece[] => {
    const hand = handOf(robot);
    const [held] = hand === undefined ? [] : [...stands].find(([, { on, place }]) => on === robot.name && place === hand) ?? [];
    return held === undefined ? [robot] : [robot, ...heldFrom(pieces, stands, pieces.get(held)!)];
};

export const carriedBy = (pieces: CellPieces, stands: Stands, robot: CellPiece): CellPiece[] =>
    [robot, ...[...stands].filter(([, { on }]) => on === robot.name).flatMap(([held]) => carriedBy(pieces, stands, pieces.get(held)!))];

export const carriedTo = (pieces: CellPieces, stands: Stands, robot: string, name: string): CellPiece[] | undefined => {
    const piece = pieces.get(name)!;
    if (name === robot) {
        return [piece];
    }
    const stand = stands.get(name);
    const under = stand === undefined ? undefined : carriedTo(pieces, stands, robot, stand.on);
    return under === undefined ? undefined : [...under, piece];
};

const withoutLooks = (mechanism: Mechanism): Mechanism => ({ ...mechanism, connectors: mechanism.connectors ?? [], links: (mechanism.links ?? []).map(({ name }) => ({ name })) });

const groundOf = ({ placement }: ClosedMechanism): Base.Frame => frameOf(placedAxes(linkPlace(placement, GROUND), axesOf(OWN_FRAME)));

export const armInCell = (pieces: readonly CellPiece[], stands: Stands, robot: ClosedMechanism): ArmInCell => {
    const [first, ...others] = pieces;
    const named = (name: string): string => nameIn(first!.name, name);
    const start: Mechanism = movedMechanism(withoutLooks(first!.mechanism), OWN_FRAME, groundOf(robot), named);
    const mechanism = others.reduce((carrier: Mechanism, piece) => {
        const { on, place, by } = stands.get(piece.name)!;
        const plain = withoutLooks(piece.mechanism);
        const [held, holder] = [connectorIn({ mechanism: plain }, by)!, connectorIn({ mechanism: carrier }, nameIn(on, place))!];
        const frame = frameOf(heldAt(axesOf(holder.frame), holder, held));
        const { connectors = [], ...mounted } = mountedMechanism(carrier, { ...holder, frame }, plain, held, nameIn(piece.name, ""));
        return { ...mounted, connectors: [...connectors, { name: nameIn(piece.name, by), link: nameIn(piece.name, held.link), frame }] };
    }, start);
    return { mechanism: { schemaVersion: FORMAT_VERSION, ...mechanism }, pieces };
};

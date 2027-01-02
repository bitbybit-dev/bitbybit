import type { Simulation } from "../api/inputs/simulation-inputs";
import { cellPoseAt, nameIn } from "../cells/cell-pose";
import type { CellMoment, CellPiece } from "../cells/cell-types";
import { copyOf } from "../kinematics/geometry";
import { closedAt, poseAt } from "../mechanisms/posed";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";
import { momentOf } from "./given-scene";
import type { GivenScene, PhysicalScene, ScenePoseShown, TouchingShapes } from "./physics-types";
import { CONTACT_LOOK } from "./physics.constants";

export const posedScene = (given: GivenScene, start: CellMoment, values: readonly number[]): ScenePoseShown => {
    const moment = { ...start, values: momentOf(given, values).values };
    if (!given.isAlone) {
        return cellPoseAt(given.pieces, moment);
    }
    const [{ name, own }] = [...given.pieces.values()] as [CellPiece];
    return poseAt(own, closedAt(own, moment.values.get(name)!));
};

export const touchingShapes = ({ nodes, isAlone }: PhysicalScene): TouchingShapes => new Map(nodes.flatMap(({ body, piece }): [string, Simulation.LinkShape | undefined][] => (body === undefined ? [] : [[
    isAlone ? body.link : nameIn(piece.name, body.link), body.pieces.length === 0 ? undefined : { bodies: body.pieces.map(({ mesh }) => ({ type: "mesh", mesh, ...CONTACT_LOOK })), frame: copyOf(OWN_FRAME) },
]])));

export const withTouching = <P extends ScenePoseShown>(pose: P, shapes: TouchingShapes): P => ({
    ...pose, links: pose.links.map(({ shape: _, addOns: __, ...link }) => {
        const shape = shapes.get(link.link);
        return shape === undefined ? link : { ...link, shape };
    }),
});

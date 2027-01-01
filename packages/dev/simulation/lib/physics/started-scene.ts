import type { Simulation } from "../api/inputs/simulation-inputs";
import { placedPieces } from "../cells/cell-pose";
import type { CellMoment } from "../cells/cell-types";
import { controlsOf } from "./controls";
import { momentIn } from "./given-scene";
import { motorsOf } from "./motors";
import { placesOf } from "./physical-scene";
import type { PhysicalScene, PhysicsAsked, StartedScene } from "./physics-types";
import { fieldsOf } from "./value-fields";

export const startedScene = (scene: PhysicalScene, start: CellMoment, motion: Simulation.MechanismMotion | Simulation.CellMotion | undefined, asked: PhysicsAsked): StartedScene => {
    const moment = momentIn(scene, start, motion, 0);
    const placed = placedPieces(scene.pieces, moment);
    const places = placesOf(scene, placed);
    const motors = motorsOf(scene, places, fieldsOf(scene, placed));
    const closed = new Map([...placed].map(([name, { placement: { values } }]) => [name, values]));
    return { ...asked, scene, places, motors, treeValues: new Map([...placed].map(([name, { placement: { treeValues } }]) => [name, treeValues])), controls: controlsOf(scene, motors, closed) };
};

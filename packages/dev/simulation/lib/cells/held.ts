import type { Simulation } from "../api/inputs/simulation-inputs";
import type { Axes } from "../kinematics/kinematics-types";
import { tipsBehind } from "../mechanisms/fingers";
import { pointAlong } from "./travel";

type Connector = Simulation.MechanismConnector;

const along = (axes: Axes, distance: number): Axes => (distance === 0 ? axes : { ...axes, origin: pointAlong(axes, axes.z, distance) });

export const heldAt = (hand: Axes, holder: Connector, held: Connector): Axes => along(hand, -tipsBehind(holder, held));

export const handAt = (grip: Axes, holder: Connector, held: Connector): Axes => along(grip, tipsBehind(holder, held));

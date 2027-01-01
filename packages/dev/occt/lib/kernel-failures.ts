import { KernelOperationError, fillFailureMessage } from "@bitbybit-dev/base";
import type { CornerFailureDetails, DesignCrashDetails, EdgeFailureDetails, RecipeFailureDetails, TrihedronFailureDetails } from "./kernel-failure-details";

export type { CornerFailureDetails, DesignCrashDetails, EdgeFailureDetails, RecipeFailureDetails, TrihedronFailureDetails } from "./kernel-failure-details";

/**
 * Every failure an OCCT operation names, by its stable code, with the values its message names: a
 * code whose type is undefined names none. `{ edges: [3, 7] }` fills the `{edges}` of the code's
 * template in `OCCT_FAILURES`.
 */
export type OcctFailureDetails = {
    "occt.boolean.failed": undefined;
    "occt.boolean.mixedDimensions": undefined;
    "occt.boolean.tessellated": undefined;
    "occt.boolean.inconsistent": undefined;
    "occt.fillet.failed": undefined;
    "occt.fillet.failedOnEdges": EdgeFailureDetails;
    "occt.fillet.failedAtCorners": CornerFailureDetails;
    "occt.fillet.insideOut": undefined;
    "occt.fillet.historyUnnumbered": undefined;
    "occt.fillet.beyondShape": undefined;
    "occt.chamfer.failed": undefined;
    "occt.chamfer.insideOut": undefined;
    "occt.chamfer.historyUnnumbered": undefined;
    "occt.chamfer.beyondShape": undefined;
    "occt.offset.failed": undefined;
    "occt.thickSolid.failed": undefined;
    "occt.loft.failed": undefined;
    "occt.revolve.failed": undefined;
    "occt.draft.failed": undefined;
    "occt.pipe.failed": undefined;
    "occt.pipe.notValid": TrihedronFailureDetails;
    "occt.pipe.tooTight": undefined;
    "occt.pipe.bendDoesNotFit": CornerFailureDetails;
    "occt.pipe.insideOut": undefined;
    "occt.pipe.alongPath": undefined;
    "occt.pipe.brokenCorner": undefined;
    "occt.pipe.pieceTooShort": undefined;
    "occt.pipe.tinyCorners": undefined;
    "occt.pipe.historyUnnumbered": undefined;
    "occt.design.crashed": DesignCrashDetails;
    "occt.recipe.failed": RecipeFailureDetails;
};

/** The code of a failure an OCCT operation names, such as `occt.fillet.failedOnEdges`. */
export type OcctFailureCode = keyof OcctFailureDetails;

/**
 * Every failure an OCCT operation names, by its stable code, with the English template of its
 * message: a `{name}` in it is filled with the failure's detail of that name. A code never changes
 * meaning between releases, so a host can translate the templates by their codes and fill its own
 * with `fillFailureMessage`; the English wording may improve.
 */
export const OCCT_FAILURES: Readonly<Record<OcctFailureCode, string>> = {
    "occt.boolean.failed": "The boolean operation could not be computed. One of the shapes may be broken, open or passing through itself.",
    "occt.boolean.mixedDimensions": "The boolean operation cannot combine shapes of different dimensions, such as a solid and an edge. Give it shapes of one kind; to divide a solid by a wire or an edge, split it instead.",
    "occt.boolean.tessellated": "The boolean operation cannot use a shape that holds only triangles, such as a mesh a recipe kept as it is. Build the recipe with facetedMeshes to cut or join its meshes.",
    "occt.boolean.inconsistent": "The boolean operation gave a result that cannot be right, a shape lost or a solid left broken, and rebuilding it did not mend it. Surfaces that touch tangentially or lie almost on each other cause it: move one shape by a small amount, or leave a clearance between them.",
    "occt.fillet.failed": "The fillet could not be built. A radius may be too large for the faces beside an edge, or the edges may meet at a corner the fillet cannot round.",
    "occt.fillet.failedOnEdges": "The fillet could not be built at these edges of the shape, counted from 0: {edges}. A radius may be too large for the faces beside them, or the edges may meet at a corner the fillet cannot round.",
    "occt.fillet.failedAtCorners": "The fillet could not round these corners, counted from 1: {corners}. The radius may be too large for the edges that meet there.",
    "occt.fillet.insideOut": "The fillet came out inside out, OCCT having turned some of its faces the wrong way, and turning them back did not give a sound solid. Try another radius, or round the edges in smaller groups.",
    "occt.fillet.historyUnnumbered": "The fillet came out inside out and was turned right, but its faces could then not be matched one to one to those its history names. Round the edges without the history, or in smaller groups.",
    "occt.fillet.beyondShape": "The fillet came out reaching further beyond the shape it rounds than a fillet can, so it was refused. The radius may be too large for the shape, or OCCT may have rounded a sharp corner on its outer side.",
    "occt.chamfer.failed": "The chamfer could not be built. A distance may be too large for the faces beside an edge, or the edges may meet at a corner the chamfer cannot cut.",
    "occt.chamfer.insideOut": "The chamfer came out inside out, OCCT having turned some of its faces the wrong way, and turning them back did not give a sound solid. Try another distance, or cut the edges in smaller groups.",
    "occt.chamfer.historyUnnumbered": "The chamfer came out inside out and was turned right, but its faces could then not be matched one to one to those its history names. Cut the edges without the history, or in smaller groups.",
    "occt.chamfer.beyondShape": "The chamfer came out reaching further beyond the shape it cuts than a chamfer can, so it was refused. A distance may be too large for the shape, or OCCT may have cut a sharp corner on its outer side.",
    "occt.offset.failed": "The offset could not be built. An inward offset may be larger than the shape allows, or a corner may be too sharp for the join type.",
    "occt.thickSolid.failed": "The thick solid could not be built. The thickness may be larger than the shape allows, or a corner may be too sharp for the join type.",
    "occt.loft.failed": "The loft could not be built. The sections may not fit together, such as open and closed wires mixed, or may lie so that the surface through them crosses itself.",
    "occt.revolve.failed": "The revolve could not be built. The profile may cross or touch the axis, which makes the swept shape pass through itself; keep the whole profile on one side of the axis.",
    "occt.draft.failed": "The draft could not be built. The angle may be too steep for the faces it tilts, the neutral plane may not cross them, the profile may not reach the stop shape, or OCCT cannot sample a profile of this exact length, which one a hair longer or shorter avoids.",
    "occt.pipe.failed": "The pipe could not be built. The profile may be too large for the bends of the path, or the path may turn a corner the profile cannot follow.",
    "occt.pipe.notValid": "The pipe came out as a shape that is not valid, part of its side missing. With the {trihedron} trihedron OCCT can do that on a path that is straight or nearly so; the discrete trihedron (isDiscreteTrihedron) builds such paths.",
    "occt.pipe.tooTight": "The path bends more tightly than the pipe's radius, so the pipe would fold through itself on the inside of the bend. Widen the path's bends beyond the radius, or make the pipe thinner.",
    "occt.pipe.bendDoesNotFit": "The bend radius does not fit the path at these corners, counted from 1: {corners}. The edges that meet there are too short to bend round it; use a smaller bend radius or longer edges.",
    "occt.pipe.insideOut": "The pipe came out inside out, because OCCT placed the profile at the far end of the path. That happens when the profile lies off the path and the path comes back to the profile's plane; place the profile on the path, at its start.",
    "occt.pipe.alongPath": "The pipe holds no volume: its profile lies along the path instead of across it, or encloses no area. Turn the profile so that the path crosses its plane.",
    "occt.pipe.brokenCorner": "The pipe came out as a shape that is not valid at a corner of its path, whichever way the corner was made. Round that corner with an arc that meets both sides smoothly, make the profile smaller, or place it on the path, at its start.",
    "occt.pipe.pieceTooShort": "The path has a piece too short for the corners at its ends, or for a profile that leans along it, so a pipe this thick would cut into itself there. Make that piece longer, make the pipe thinner, place the profile square across the path, or draw the turn as an arc that meets both sides smoothly.",
    "occt.pipe.tinyCorners": "The path turns only slightly where short pieces of it meet, and the kernel cannot round such corners for several profiles, or for an open one. Draw that stretch as one smooth curve through the same points, or as one straight line.",
    "occt.pipe.historyUnnumbered": "The pipe came out right past a sharp corner of its path only after a repair, and its faces could then not be matched one to one to those its history names. Sweep without the history, or round that corner with an arc that meets both sides smoothly.",
    "occt.design.crashed": "The kernel crashed while a design build made the feature {feature} ({path}), and every shape made before it is gone. Leave that feature out, or change it, to build the rest.",
    "occt.recipe.failed": "The recipe could not build node {node}, which root {root} places: {reason}.",
};

/**
 * The error an OCCT operation throws when the kernel could not complete it: a `KernelOperationError`
 * with the code, its details, and its English template filled with them.
 * @param code - The failure's code
 * @param details - The values its message names, for a code that names any
 * @returns The error to throw
 */
export function occtFailure<C extends OcctFailureCode>(code: C, ...details: OcctFailureDetails[C] extends undefined ? [] : [OcctFailureDetails[C]]): KernelOperationError {
    const [values] = details;
    return new KernelOperationError(code, fillFailureMessage(OCCT_FAILURES[code], values), values);
}

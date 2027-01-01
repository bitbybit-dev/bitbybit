import type * as Inputs from "../../../inputs";
import { dot3, subtract3 } from "./vectors";

type Vec3 = Inputs.Base.Vector3;

const PARALLEL_SHARE = 1e-12;

export const closestAlongLines = (firstOrigin: Vec3, firstDirection: Vec3, secondOrigin: Vec3, secondDirection: Vec3): [number, number] | undefined => {
    const between = subtract3(firstOrigin, secondOrigin);
    const firstSquared = dot3(firstDirection, firstDirection);
    const secondSquared = dot3(secondDirection, secondDirection);
    const shared = dot3(firstDirection, secondDirection);
    const spread = firstSquared * secondSquared - shared * shared;
    if (!(spread > PARALLEL_SHARE * firstSquared * secondSquared)) {
        return undefined;
    }
    const firstReach = dot3(firstDirection, between);
    const secondReach = dot3(secondDirection, between);
    return [(shared * secondReach - secondSquared * firstReach) / spread, (firstSquared * secondReach - shared * firstReach) / spread];
};

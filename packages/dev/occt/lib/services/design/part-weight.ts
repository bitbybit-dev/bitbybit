import type * as Inputs from "../../api/inputs";
import type { Weight } from "./assembly-mechanism-types";
import type { Part } from "./assembly-types";
import type { Matrix } from "./placement";
import type { DesignRunContext } from "./state";

const QUESTION = ["partWeight"];
const INERTIA_FROM = 3;

function measured({ shape }: Part, { occt }: DesignRunContext): readonly number[] {
    const { center, inertia: { xx, yy, zz, xy, xz, yz } } = occt.analysis.measure.massProperties({ shape });
    return [...center, xx, yy, zz, xy, xz, yz];
}

export function weightAt(world: Matrix, part: Part, context: DesignRunContext): Weight | undefined {
    const { mass, volume, shapeHash } = part;
    if (mass === undefined || volume === undefined) {
        return undefined;
    }
    const { base, cache } = context;
    const numbers = cache.answersOf(shapeHash)(QUESTION, () => measured(part, context));
    const [xx, yy, zz, xy, xz, yz] = base.vector.mul({ vector: numbers.slice(INERTIA_FROM), scalar: mass / volume }) as [number, number, number, number, number, number];
    const properties = { volume, mass, center: numbers.slice(0, INERTIA_FROM) as Inputs.Base.Point3, inertia: { xx, yy, zz, xy, xz, yz } };
    const { center, inertia } = base.mesh.transformMassProperties({ properties, transformation: [world] });
    return { mass, center, inertia };
}

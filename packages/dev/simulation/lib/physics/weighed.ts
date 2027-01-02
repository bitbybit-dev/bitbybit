import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { compiledSound } from "../mechanisms/compile";
import { linksOf } from "../mechanisms/moved";
import { unitsInMeter } from "../mechanisms/units";
import { linkBodies, roundedTo } from "./link-bodies";
import type { ShapeSource } from "./physics-types";
import { WRITTEN_DIGITS } from "./physics.constants";
import { unweighedMessage } from "./wording";

const rounded = (number: number): number => roundedTo(number, WRITTEN_DIGITS);

export const weighedMechanism = (mechanism: Simulation.Mechanism, shapes: ShapeSource, density: number): Simulation.Mechanism => {
    const own = compiledSound(mechanism);
    const weighed = linkBodies(mechanism, own, shapes, density, unitsInMeter({ unit: own.unit }));
    const lost = weighed.find(({ lacksWeight }) => lacksWeight);
    if (lost !== undefined) {
        throw new InputError(unweighedMessage(lost.link), "mechanism");
    }
    const bodies = new Map(weighed.map(body => [body.link, body]));
    const given = new Map((mechanism.links ?? []).map(link => [link.name, link]));
    return {
        ...mechanism,
        links: linksOf(mechanism).map((name): Simulation.MechanismLink => {
            const link = given.get(name) ?? { name };
            const { mass, center, inertia: { xx, yy, zz, xy, xz, yz } } = bodies.get(name)!;
            const [x, y, z] = center.map(rounded) as [number, number, number];
            return {
                ...link, mass: link.mass ?? rounded(mass), center: link.center ?? [x, y, z],
                inertia: link.inertia ?? { xx: rounded(xx), yy: rounded(yy), zz: rounded(zz), xy: rounded(xy), xz: rounded(xz), yz: rounded(yz) },
            };
        }),
    };
};

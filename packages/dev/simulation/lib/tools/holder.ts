import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { fitting, standingAt, turned } from "./bodies";
import type { Body } from "./tools-types";
import { COLLAR, DARK_STEEL, SEAT } from "./tools.constants";

export const collarHeight = (radius: number, room: number): number => Math.min(COLLAR.height * radius, COLLAR.longest * room);

export const collarBody = (radius: number, height: number): Body => {
    const { cone, groove, deep, rounding } = COLLAR;
    const [length, inner] = [cone.length * radius, (1 - deep) * radius];
    const [start, bottom, top, end] = groove.map(share => share * height) as [number, number, number, number];
    const profile: Base.Point2[] = [
        [0, -length], [cone.tip * radius, -length], [cone.radius * radius, 0], [radius, 0], [radius, start], [inner, bottom], [inner, top], [radius, end], [radius, height], [0, height],
    ];
    return turned(DARK_STEEL, profile, { rounding: rounding * Math.min(radius, height / COLLAR.height) });
};

export const seatOn = (link: string, height: number, fits: string): Simulation.MechanismConnector => ({ name: SEAT, link, frame: standingAt(height), ...fitting(fits) });

export const collarSeat = (link: string, collarHigh: number, fits: string): Simulation.MechanismConnector => seatOn(link, (COLLAR.groove[1] + COLLAR.groove[2]) / 2 * collarHigh, fits);

export const withoutSeat = ({ connectors = [], ...tool }: Simulation.Mechanism): Simulation.Mechanism => ({ ...tool, connectors: connectors.filter(({ name }) => name !== SEAT) });

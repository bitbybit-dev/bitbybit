import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, distanceOf, gapOf, times } from "../kinematics/geometry";
import { placedMechanism } from "../kinematics/tree";
import type { CompiledMechanism } from "../mechanisms/mechanism-types";
import { OWN_FRAME } from "../mechanisms/mechanisms.constants";
import { poseAt } from "../mechanisms/posed";
import { factsOfBodies, factsTogether } from "./contact-pieces";
import type { LinkBody, LinkWeight, ShapeFacts, ShapeSource } from "./physics-types";
import { BALL_SHARE, BARE_MASS, ROD_SLENDERNESS, SAME_SHARE, SPHERE_SHARE, STANDARD_DENSITY } from "./physics.constants";

type Link = Simulation.MechanismLink;
type LinkShape = Simulation.LinkShape;
type Inertia = Base.InertiaTensor;

const { frame, math } = base;
const SOLID = 3;
const IN_PLACE: LinkShape = { frame: OWN_FRAME };

const scaledInertia = ({ xx, yy, zz, xy, xz, yz }: Inertia, by: number): Inertia => ({ xx: xx * by, yy: yy * by, zz: zz * by, xy: xy * by, xz: xz * by, yz: yz * by });

const weightedAs = ({ mass, center, inertia }: LinkWeight, asked: number): LinkWeight => ({ mass: asked, center, inertia: scaledInertia(inertia, asked / mass) });

const ballOf = (mass: number, center: Base.Point3, perMeter: number): LinkWeight => {
    const radius = Math.cbrt(mass / (SPHERE_SHARE * STANDARD_DENSITY)) * perMeter;
    const about = BALL_SHARE * mass * radius ** 2;
    return { mass, center, inertia: { xx: about, yy: about, zz: about, xy: 0, xz: 0, yz: 0 } };
};

const rodOf = ({ start, end }: Base.Line3): Simulation.RevolvedBody => {
    const long = distanceOf(start, end);
    const radius = long / ROD_SLENDERNESS / 2;
    return { type: "revolved", profile: [[0, 0], [radius, 0], [radius, long], [0, long]], frames: [frame.fromPointAndNormal({ origin: start, normal: times(gapOf(end, start), 1 / long) })] };
};

const linesAsModelled = (own: CompiledMechanism): Base.Line3[][] => {
    const placement = placedMechanism(own.model, own.values.map(({ modelled }) => modelled));
    return poseAt(own, { placement, isClosed: true, stopped: [] }).links.map(({ lines }) => lines.filter(({ start, end }) => distanceOf(start, end) > SAME_SHARE * own.model.size));
};

const standsSomewhere = ({ bodies }: LinkShape): boolean => bodies === undefined || bodies.some(({ frames }) => frames?.length !== 0);

const shapesOf = ({ shape, addOns = [] }: Link): LinkShape[] => [...(shape === undefined ? [] : [shape]), ...addOns].filter(standsSomewhere);

const knownFacts = (shapes: readonly LinkShape[], of: ShapeSource): ShapeFacts[] => shapes.flatMap(shape => of(shape) ?? []);

const originOf = ({ joints }: CompiledMechanism, link: number): Base.Point3 => joints.find(({ child, closesLoop }) => child === link && !closesLoop)?.axes.origin ?? [0, 0, 0];

const weightOf = (given: Link, drawn: LinkWeight | undefined, origin: Base.Point3, density: number, perMeter: number): LinkWeight => {
    const { mass, center, inertia } = given;
    const found = drawn === undefined || !(drawn.mass > 0) ? undefined : drawn;
    if (mass === undefined) {
        return found === undefined ? ballOf(BARE_MASS, origin, perMeter) : weightedAs(found, found.mass * density / perMeter ** SOLID);
    }
    if (mass === 0) {
        return ballOf(BARE_MASS, center ?? origin, perMeter);
    }
    const own = { mass, center: center ?? found?.center ?? origin };
    return inertia !== undefined ? { ...own, inertia } : { ...(found === undefined ? ballOf(mass, own.center, perMeter) : weightedAs(found, mass)), center: own.center };
};

const isWeighedInFull = ({ mass, center, inertia }: Link): boolean => mass !== undefined && center !== undefined && inertia !== undefined;

export const linkBodies = (mechanism: Simulation.Mechanism, own: CompiledMechanism, of: ShapeSource, density: number, perMeter: number): LinkBody[] => {
    const given = new Map((mechanism.links ?? []).map(link => [link.name, link]));
    const lines = linesAsModelled(own);
    return own.links.map((name, at): LinkBody => {
        const link = given.get(name) ?? { name };
        const isHidden = own.hidden.has(name);
        const drawn = isHidden ? [] : shapesOf(link);
        const facts = knownFacts(drawn, of);
        const touching = link.contact?.filter(standsSomewhere) ?? drawn;
        const touched = link.contact === undefined ? facts : knownFacts(touching, of);
        const rods = lines[at]!;
        const weighed = facts.length > 0 ? factsTogether(facts).weighed : rods.length === 0 || isHidden ? undefined : factsOfBodies(rods.map(rodOf), IN_PLACE).weighed;
        return {
            link: name, ...weightOf(link, weighed, originOf(own, at), density, perMeter), isEstimated: link.mass === undefined,
            lacksWeight: facts.length < drawn.length && !isWeighedInFull(link), lacksTouch: touched.length < touching.length, pieces: touched.flatMap(({ pieces }) => pieces), friction: link.friction,
        };
    });
};

export const inertiaOver = ({ xx, yy, zz, xy, xz, yz }: Inertia, [x, y, z]: Base.Vector3): Base.Vector3 => [xx * x + xy * y + xz * z, xy * x + yy * y + yz * z, xz * x + yz * y + zz * z];

export const roundedTo = (number: number, digits: number): number => math.roundToSignificantDigits({ number, digits });

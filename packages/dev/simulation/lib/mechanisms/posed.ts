import type { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, distanceOf, frameOf, placeMatrix, placedAxes, placedPoint } from "../kinematics/geometry";
import type { Axes, LinkPlace, Placement } from "../kinematics/kinematics-types";
import { drivenTasks, mechanismClosed } from "../kinematics/reach";
import { linkPlace, placedMechanism } from "../kinematics/tree";
import { beyondLimits, stoppedJoints } from "./compile";
import type { ClosedMechanism, CompiledMechanism, JointAxes, LinkMarks } from "./mechanism-types";
import { BRANCH_SHARE, LIMIT_SLACK, SAME_PLACE, SLIDING } from "./mechanisms.constants";

const lineOf = (start: Base.Point3, end: Base.Point3): Base.Line3 => ({ start, end });

const frameAt = (place: LinkPlace, axes: Axes): Base.Frame => frameOf(placedAxes(place, axes));

const linkMarks = ({ links, joints, connectors }: CompiledMechanism): LinkMarks[] => {
    const marks = links.map((): LinkMarks => ({ places: [] }));
    const mark = (link: number, { origin }: Axes): void => {
        marks[link]?.places.push(origin);
    };
    joints.forEach(joint => {
        mark(joint.link, joint.axes);
        if (joint.closesLoop) {
            mark(joint.child, joint.childAxes);
        } else {
            marks[joint.child]!.carrier = joint;
        }
    });
    connectors.forEach(({ link, axes }) => {
        mark(link, axes);
    });
    return marks;
};

const farthestFrom = (from: Base.Point3, places: readonly Base.Point3[]): Base.Point3 =>
    places.reduce((far, place) => (distanceOf(from, place) > distanceOf(from, far) ? place : far), from);

const isRepeated = (places: readonly Base.Point3[], same: number): boolean[] => {
    const seen = new Set<string>();
    return places.map(place => {
        const cell = String(place.map(along => Math.round(along / same)));
        const isSeen = seen.has(cell);
        seen.add(cell);
        return isSeen;
    });
};

const modelledLines = ({ places, carrier }: LinkMarks, size: number): Base.Line3[] => {
    const start = (carrier?.type === "free" ? undefined : carrier?.axes.origin) ?? places.at(-1);
    if (start === undefined) {
        return [];
    }
    const same = SAME_PLACE * size;
    const repeated = isRepeated(places, same);
    const far = farthestFrom(start, places);
    const trunk = lineOf(start, far);
    const branches = places.flatMap((place, at): Base.Line3[] => {
        const foot = base.line.closestPoint({ line: trunk, point: place });
        const isDrawn = distanceOf(foot, place) <= same || repeated[at]!;
        return isDrawn ? [] : [lineOf(distanceOf(foot, place) < BRANCH_SHARE * distanceOf(start, place) ? foot : start, place)];
    });
    return distanceOf(start, far) <= same ? [] : [trunk, ...branches];
};

const slideLine = (own: CompiledMechanism, placement: Placement, link: number, carrier: JointAxes | undefined): Base.Line3[] => {
    if (carrier === undefined || !SLIDING.has(carrier.type)) {
        return [];
    }
    const [start, end] = [carrier.link, link].map(at => placedPoint(linkPlace(placement, at), carrier.axes.origin)) as [Base.Point3, Base.Point3];
    return distanceOf(start, end) <= SAME_PLACE * own.model.size ? [] : [lineOf(start, end)];
};

const averageLength = (own: CompiledMechanism, marks: readonly LinkMarks[], modelled: readonly Base.Line3[][]): number => {
    const together = base.vector.sum({ vector: modelled.flat().map(({ start, end }) => distanceOf(start, end)) });
    const counted = modelled.filter((lines, at) => lines.length > 0 || (marks[at]!.carrier?.type !== "fastened" && !own.hidden.has(own.links[at]!)));
    return together / counted.length || own.model.size;
};

export const withStopped = (pose: Simulation.MechanismPose, stopped: readonly string[]): Simulation.MechanismPose =>
    ({ ...pose, joints: pose.joints.map(joint => ({ ...joint, stopped: stopped.includes(joint.name) })) });

export const closedAt = (own: CompiledMechanism, asked: readonly number[]): ClosedMechanism => {
    const { values, isClosed, isReached } = mechanismClosed(own.model, asked);
    const stopped = [...beyondLimits(own, asked, LIMIT_SLACK), ...(isReached ? [] : stoppedJoints(own, drivenTasks(own.model, asked), values))];
    return { placement: placedMechanism(own.model, values), isClosed, stopped };
};

export const poseAt = (own: CompiledMechanism, { placement, isClosed: closed, stopped }: ClosedMechanism): Simulation.MechanismPose => {
    const marks = linkMarks(own);
    const modelled = marks.map((on, at) => (own.hidden.has(own.links[at]!) ? [] : modelledLines(on, own.model.size)));
    return {
        values: [...placement.values], closed, linkLength: averageLength(own, marks, modelled), ...(own.unit === undefined ? {} : { unit: own.unit }),
        links: own.links.map((link, at) => {
            const place = linkPlace(placement, at);
            if (own.hidden.has(link)) {
                return { link, matrix: placeMatrix(place), lines: [], hidden: true };
            }
            const lines = modelled[at]!.map(({ start, end }) => lineOf(placedPoint(place, start), placedPoint(place, end)));
            return { link, matrix: placeMatrix(place), lines: [...slideLine(own, placement, at, marks[at]!.carrier), ...lines], ...own.looks.get(link) };
        }),
        connectors: own.connectors.map(({ link, axes, ...connector }) => ({ ...connector, link: own.links[link]!, frame: frameAt(linkPlace(placement, link), axes) })),
        joints: own.joints.map(joint => ({
            name: joint.name, type: joint.type, ...(own.links[joint.link] === undefined ? {} : { parent: own.links[joint.link]! }), child: own.links[joint.child]!, ...(joint.isPassive ? { passive: true } : {}), frame: frameAt(linkPlace(placement, joint.link), joint.axes), moved: frameAt(linkPlace(placement, joint.child), joint.childAxes), stopped: stopped.includes(joint.name),
        })),
    };
};

import { Base } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base } from "../kinematics/geometry";
import type { JointType, Lengths, LengthUnit } from "./mechanism-types";
import { LENGTH_LIMITS, SCALE_DIGITS } from "./mechanisms.constants";

type Mechanism = Simulation.Mechanism;
type Joint = Simulation.MechanismJoint;
type Connector = Simulation.MechanismConnector;
type Placed = (frame: Base.Frame) => Base.Frame;

const { metre } = Base.unitOfLengthEnum;
const ORIGIN: Base.Point3 = [0, 0, 0];

export const UNITS: readonly LengthUnit[] = Object.values(Base.unitOfLengthEnum);

export const isUnit = (value: unknown): value is LengthUnit => UNITS.some(unit => unit === value);

const lengthIn = (value: number, from: LengthUnit, to: LengthUnit): number => base.math.convertLength({ value, from, to });

export const fromMeters = <Name extends string>(sizes: Lengths<Name>, unit: LengthUnit): Lengths<Name> =>
    Object.fromEntries(Object.entries<number>(sizes).map(([name, meters]) => [name, lengthIn(meters, metre, unit)])) as Record<Name, number>;

export const unitsInMeter = ({ unit }: Pick<Mechanism, "unit">): number => (isUnit(unit) ? lengthIn(1, metre, unit) : 1);

export const scaleOfFile = (mechanism: Pick<Mechanism, "unit">, given: number | undefined): Pick<Simulation.LinkShape, "scale"> => {
    const scale = given ?? unitsInMeter(mechanism);
    return scale === 1 ? {} : { scale };
};

const lengthsOf = (type: JointType, factor: number): number => (type === "slider" ? factor : 1);

const scaledFollows = ({ type, follows }: Joint, types: ReadonlyMap<string, JointType>, factor: number): Pick<Joint, "follows"> => {
    if (follows === undefined) {
        return {};
    }
    const { joint, ratio = 1, shift = 0 } = follows;
    const [own, followed] = [lengthsOf(type, factor), lengthsOf(types.get(joint)!, factor)];
    return { follows: { ...follows, ...(own === followed ? {} : { ratio: ratio * own / followed }), ...(shift === 0 ? {} : { shift: shift * own }) } };
};

const scaledPairs = (pairs: readonly Base.Point2[], ...[first, second]: Base.Point2): Base.Point2[] => pairs.map(([width, other]) => [width * first, other * second]);

const scaledFingers = ({ width, fingers }: Connector, types: ReadonlyMap<string, JointType>, factor: number): Pick<Connector, "width" | "fingers"> => {
    const scaledWidth = width === undefined ? {} : { width: width * factor };
    if (fingers === undefined) {
        return scaledWidth;
    }
    const { joint, ratio = 1, shift = 0, table, behind } = fingers;
    const own = lengthsOf(types.get(joint)!, factor);
    const scaledBehind = behind === undefined ? {} : { behind: scaledPairs(behind, factor, factor) };
    if (table !== undefined) {
        return { ...scaledWidth, fingers: { ...fingers, ...scaledBehind, table: scaledPairs(table, factor, own) } };
    }
    return { ...scaledWidth, fingers: { ...fingers, ...scaledBehind, ...(own === factor ? {} : { ratio: ratio * own / factor }), ...(shift === 0 ? {} : { shift: shift * own }) } };
};

const scaledLimits = ({ type, limits }: Joint, factor: number): Pick<Joint, "limits"> => (limits === undefined ? {} : {
    limits: { ...limits, ...(limits.speed === undefined ? {} : { speed: limits.speed * lengthsOf(type, factor) }), ...Object.fromEntries(LENGTH_LIMITS.flatMap(name => (limits[name] === undefined ? [] : [[name, base.vector.mul({ vector: limits[name], scalar: factor })]]))) },
});

const scaledValues = (joint: Joint, factor: number): Partial<Joint> => Object.fromEntries(LENGTH_LIMITS.flatMap(name => (joint[name] === undefined ? [] : [[name, joint[name] * factor]])));

const scaledShape = <Shape extends Simulation.LinkShape>({ scale: own = 1, ...shape }: Shape, factor: number, placed: Placed): Omit<Shape, "scale"> & Pick<Simulation.LinkShape, "scale"> => {
    const scale = base.math.roundToSignificantDigits({ number: own * factor, digits: SCALE_DIGITS });
    return { ...shape, frame: placed(shape.frame), ...(scale === 1 ? {} : { scale }) };
};

const scaledMotor = ({ type, motor }: Joint, factor: number): Pick<Joint, "motor"> => (motor?.give === undefined ? {} : { motor: { ...motor, give: motor.give * lengthsOf(type, factor) } });

const scaledInertia = (inertia: Base.InertiaTensor, factor: number): Base.InertiaTensor =>
    Object.fromEntries(Object.entries<number>({ ...inertia }).map(([entry, value]) => [entry, value * factor ** 2])) as Record<keyof Base.InertiaTensor, number>;

export const scaledMechanism = (mechanism: Mechanism, factor: number, center = ORIGIN): Mechanism => {
    const { joints, connectors, links } = mechanism;
    const transformation = base.transforms.uniformScaleFromCenter({ center, scale: factor });
    const placedPoint = (point: Base.Point3): Base.Point3 => base.point.transformPoint({ point, transformation });
    const placed: Placed = frame => ({ ...frame, origin: placedPoint(frame.origin) });
    const types = new Map(joints.map(({ name, type }) => [name, type]));
    return {
        ...mechanism,
        joints: joints.map(joint => ({
            ...joint, frame: placed(joint.frame), ...(joint.childFrame === undefined ? {} : { childFrame: placed(joint.childFrame) }),
            ...scaledValues(joint, factor), ...scaledLimits(joint, factor), ...scaledFollows(joint, types, factor), ...scaledMotor(joint, factor),
        })),
        ...(connectors === undefined ? {} : { connectors: connectors.map(connector => ({ ...connector, frame: placed(connector.frame), ...scaledFingers(connector, types, factor) })) }),
        ...(links === undefined ? {} : {
            links: links.map(link => ({
                ...link,
                ...(link.center === undefined ? {} : { center: placedPoint(link.center) }),
                ...(link.inertia === undefined ? {} : { inertia: scaledInertia(link.inertia, factor) }),
                ...(link.contact === undefined ? {} : { contact: link.contact.map(shape => scaledShape(shape, factor, placed)) }),
                ...(link.shape === undefined ? {} : { shape: scaledShape(link.shape, factor, placed) }),
                ...(link.addOns === undefined ? {} : { addOns: link.addOns.map(addOn => ({ ...scaledShape(addOn, factor, placed), name: addOn.name })) }),
            })),
        }),
    };
};

export const mechanismInUnit = (mechanism: Mechanism, unit: Mechanism["unit"]): Mechanism => {
    const { unit: own } = mechanism;
    return isUnit(own) && isUnit(unit) && own !== unit ? { ...scaledMechanism(mechanism, lengthIn(1, own, unit)), unit } : mechanism;
};

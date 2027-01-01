import { GlobalCDNProvider } from "@bitbybit-dev/base";
import type { FactoryArm, FlatArm, InLineArm, ModelFacts, RobotAxis, RobotModel, UniversalArm } from "./model-types";
import { ABB, FACTORY_ARMS, FACTORY_VALUES, FLAT_ARMS, FRANKA, IIWA, IN_LINE_ARMS, IRB_910SC, KUKA, KUKA_ARMS, KUKA_VALUES, UNIVERSAL, UNIVERSAL_ARMS, X_ARMS, XARM } from "./models.constants";
import { base } from "../kinematics/geometry";
import { HALF_TURN, QUARTER_TURN } from "../kinematics/kinematics.constants";

type Row = Omit<RobotAxis, "name">;
type PlainRow = Readonly<Omit<Row, "limits">> & { readonly limits: readonly [number, number] };

const numbered = (rows: readonly PlainRow[]): RobotAxis[] => rows.map(({ limits: [least, most], ...row }, at) => ({ name: `axis ${at + 1}`, ...row, limits: [least, most] }));

const universalArm = ({ model, payload, reach, d1, a2, a3, d4, d5, d6, speeds, isEndless = false }: UniversalArm): RobotModel => {
    const rows: Row[] = [{ d: d1, alpha: QUARTER_TURN }, { a: a2 }, { a: a3 }, { d: d4, alpha: QUARTER_TURN }, { d: d5, alpha: -QUARTER_TURN }, { d: d6 }];
    const { maker, joints, values, turn: [least, most], sources } = UNIVERSAL;
    return {
        maker, model, payload, reach, speeds: [...speeds], sources: [...sources, `${model} technical data sheet`],
        axes: rows.map((row, at) => ({ name: joints[at]!, ...row, value: values[at]!, ...(isEndless && at === rows.length - 1 ? {} : { limits: [least, most] }) })),
    };
};

const factoryArm = ({ model, payload, reach, height, shoulderOffset, upperArm, elbowOffset, forearm, flange, turns, speeds, sources }: FactoryArm): RobotModel => {
    const rows: Row[] = [
        { d: height, a: shoulderOffset, alpha: -QUARTER_TURN }, { a: upperArm, theta: -QUARTER_TURN }, { a: elbowOffset, alpha: -QUARTER_TURN },
        { d: forearm, alpha: QUARTER_TURN }, { alpha: -QUARTER_TURN }, { d: flange, theta: HALF_TURN },
    ];
    return { maker: ABB, model, payload, reach, speeds: [...speeds], sources: [...sources], axes: numbered(rows.map((row, at) => ({ ...row, limits: turns[at]!, value: FACTORY_VALUES[at]! }))) };
};

const kukaArm = ({ model, payload, reach, height, shoulderOffset, upperArm, elbowOffset, forearm, flange, turns, speeds, sources }: FactoryArm): RobotModel => {
    const rows: Row[] = [
        { d: -height, alpha: HALF_TURN }, { a: shoulderOffset, alpha: QUARTER_TURN }, { a: upperArm, theta: -QUARTER_TURN },
        { d: -forearm, a: elbowOffset, alpha: QUARTER_TURN }, { alpha: -QUARTER_TURN }, { d: -flange, alpha: QUARTER_TURN },
    ];
    return {
        maker: KUKA, model, payload, reach, speeds: [...speeds], sources: [...sources], isModified: true, isToolTurned: true,
        axes: numbered(rows.map((row, at) => ({ ...row, limits: turns[at]!, value: KUKA_VALUES[at]! }))),
    };
};

const inLineArm = ({ model, payload, reach, height, upperArm, forearm, speeds }: InLineArm): RobotModel => {
    const rows: Row[] = [
        { d: height, alpha: -QUARTER_TURN }, { alpha: QUARTER_TURN }, { d: upperArm, alpha: QUARTER_TURN }, { alpha: -QUARTER_TURN },
        { d: forearm, alpha: -QUARTER_TURN }, { alpha: QUARTER_TURN }, { d: IIWA.flange },
    ];
    const { maker, turns, values, sources } = IIWA;
    return { maker, model, payload, reach, speeds: [...speeds], sources: [...sources], axes: numbered(rows.map((row, at) => ({ ...row, limits: [-turns[at]!, turns[at]!], value: values[at]! }))) };
};

const flatArm = ({ model, payload, reach, upperArm }: FlatArm): RobotModel => {
    const { forearm, armHeight, forearmRise, quillDrop, values, limits, speeds, sources } = IRB_910SC;
    const rows: Row[] = [{ d: armHeight, a: upperArm }, { d: forearmRise, a: forearm }, { d: quillDrop, slides: true, alpha: HALF_TURN }, {}];
    return { maker: ABB, model, payload, reach, speeds: [...speeds], sources: [...sources], axes: numbered(rows.map((row, at) => ({ ...row, limits: limits[at]!, value: values[at]! }))) };
};

const xArm = ({ model, payload, reach, rows }: (typeof X_ARMS)[number]): RobotModel => {
    const { maker, speed, sources } = XARM;
    return { maker, model, payload, reach, speeds: rows.map(() => speed), sources: [...sources], axes: numbered(rows) };
};

const franka = ({ rows, speeds, sources, ...facts }: typeof FRANKA): RobotModel => ({ ...facts, speeds: [...speeds], sources: [...sources], axes: numbered(rows), isModified: true });

const recipes = <Arm extends ModelFacts>(arms: readonly Arm[], make: (arm: Arm) => RobotModel): [string, () => RobotModel][] => arms.map(arm => [arm.model, () => make(arm)]);

const MODELS: ReadonlyMap<unknown, () => RobotModel> = new Map([
    ...recipes(UNIVERSAL_ARMS, universalArm), ...recipes([FRANKA], franka), ...recipes(IN_LINE_ARMS, inLineArm),
    ...recipes(KUKA_ARMS, kukaArm),
    ...recipes(FACTORY_ARMS, factoryArm), ...recipes(FLAT_ARMS, flatArm), ...recipes(X_ARMS, xArm),
]);

export const shapesFileOf = (model: string): string => `${GlobalCDNProvider.BITBYBIT_LIBRARY_PREFIX}robots/${model.toLowerCase().replace(/[^a-z\d]+/g, "-")}.glb`;

export const robotModel = (model: unknown): RobotModel | undefined => MODELS.get(model)?.();

export const scaledAxis = (axis: RobotAxis, scale: number): RobotAxis => {
    const { a = 0, d = 0, limits, value = 0, slides = false, speed } = axis;
    const slid = { value: value * scale, ...(limits === undefined ? {} : { limits: base.vector.mul({ vector: limits, scalar: scale }) as [number, number] }), ...(speed === undefined ? {} : { speed: speed * scale }) };
    return { ...axis, a: a * scale, d: d * scale, ...(slides ? slid : {}) };
};

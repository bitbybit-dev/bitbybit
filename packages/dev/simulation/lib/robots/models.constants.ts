import { Simulation } from "../api/inputs/simulation-inputs";
import type { FactoryArm, FlatArm, InLineArm, UniversalArm } from "./model-types";

const { universalRobotsModelEnum, frankaModelEnum, kukaModelEnum, abbModelEnum, ufactoryModelEnum } = Simulation;

export const UNIVERSAL = {
    maker: "Universal Robots",
    joints: ["base", "shoulder", "elbow", "wrist 1", "wrist 2", "wrist 3"],
    values: [0, -90, -90, -90, 90, 0],
    turn: [-360, 360],
    sources: ["DH parameters for calculations of kinematics and dynamics"],
} as const;

const UR3E: UniversalArm = { model: universalRobotsModelEnum.ur3e, payload: 3, reach: 0.54, d1: 0.15185, a2: -0.24355, a3: -0.2132, d4: 0.13105, d5: 0.08535, d6: 0.0921, speeds: [180, 180, 180, 360, 360, 360], isEndless: true };
const UR5E: UniversalArm = { model: universalRobotsModelEnum.ur5e, payload: 5, reach: 0.85, d1: 0.1625, a2: -0.425, a3: -0.3922, d4: 0.1333, d5: 0.0997, d6: 0.0996, speeds: [180, 180, 180, 180, 180, 180] };
const UR7E: UniversalArm = { ...UR5E, model: universalRobotsModelEnum.ur7e, payload: 7.5, reach: 0.92 };
const UR8_LONG: UniversalArm = { model: universalRobotsModelEnum.ur8Long, payload: 8, reach: 1.75, d1: 0.2186, a2: -0.8989, a3: -0.7149, d4: 0.1824, d5: 0.1361, d6: 0.1434, speeds: [180, 180, 240, 300, 300, 300] };
const UR10E: UniversalArm = { model: universalRobotsModelEnum.ur10e, payload: 12.5, reach: 1.3, d1: 0.1807, a2: -0.6127, a3: -0.57155, d4: 0.17415, d5: 0.11985, d6: 0.11655, speeds: [120, 120, 180, 180, 180, 180] };
const UR12E: UniversalArm = { ...UR10E, model: universalRobotsModelEnum.ur12e };
const UR15: UniversalArm = { model: universalRobotsModelEnum.ur15, payload: 15, reach: 1.3, d1: 0.2186, a2: -0.6475, a3: -0.5164, d4: 0.1824, d5: 0.1361, d6: 0.1434, speeds: [180, 180, 240, 300, 300, 300] };
const UR16E: UniversalArm = { model: universalRobotsModelEnum.ur16e, payload: 16, reach: 0.9, d1: 0.1807, a2: -0.4784, a3: -0.36, d4: 0.17415, d5: 0.11985, d6: 0.11655, speeds: [120, 120, 180, 180, 180, 180] };
const UR18: UniversalArm = { model: universalRobotsModelEnum.ur18, payload: 18, reach: 0.95, d1: 0.2186, a2: -0.475, a3: -0.3389, d4: 0.1824, d5: 0.1361, d6: 0.1434, speeds: [180, 180, 240, 300, 300, 300] };
const UR20: UniversalArm = { model: universalRobotsModelEnum.ur20, payload: 20, reach: 1.75, d1: 0.2363, a2: -0.862, a3: -0.7287, d4: 0.201, d5: 0.1593, d6: 0.1543, speeds: [120, 120, 150, 210, 210, 210] };
const UR30: UniversalArm = { model: universalRobotsModelEnum.ur30, payload: 30, reach: 1.3, d1: 0.2363, a2: -0.637, a3: -0.5037, d4: 0.201, d5: 0.1593, d6: 0.1543, speeds: [120, 120, 150, 210, 210, 210] };
export const UNIVERSAL_ARMS = [UR3E, UR5E, UR7E, UR8_LONG, UR10E, UR12E, UR15, UR16E, UR18, UR20, UR30];

export const FRANKA = {
    maker: "Franka Robotics", model: frankaModelEnum.frankaResearch3, payload: 3, reach: 0.855,
    rows: [
        { d: 0.333, limits: [-166, 166] },
        { alpha: -90, limits: [-105, 105], value: -45 },
        { alpha: 90, d: 0.316, limits: [-166, 166] },
        { a: 0.0825, alpha: 90, limits: [-176, -7], value: -135 },
        { a: -0.0825, alpha: -90, d: 0.384, limits: [-165, 165] },
        { alpha: 90, limits: [25, 265], value: 90 },
        { a: 0.088, alpha: 90, d: 0.107, limits: [-175, 175], value: 45 },
    ],
    speeds: [150, 150, 150, 150, 301, 239, 301],
    sources: ["Control Interface Specification and Robot Limits, Franka Research 3", "Datasheet Franka Research 3, R02212, release 2.6"],
} as const;

export const KUKA = "KUKA";
export const IIWA = {
    maker: KUKA, flange: 0.126, values: [0, 30, 0, -60, 0, 90, 0], turns: [170, 120, 170, 120, 170, 120, 175],
    sources: ["Brochure LBR iiwa"],
} as const;
const IIWA_7: InLineArm = { model: kukaModelEnum.lbrIiwa7, payload: 7, reach: 0.8, height: 0.34, upperArm: 0.4, forearm: 0.4, speeds: [98, 98, 100, 130, 140, 180, 180] };
const IIWA_14: InLineArm = { model: kukaModelEnum.lbrIiwa14, payload: 14, reach: 0.82, height: 0.36, upperArm: 0.42, forearm: 0.4, speeds: [85, 85, 100, 75, 130, 135, 135] };
export const IN_LINE_ARMS = [IIWA_7, IIWA_14];

export const KUKA_VALUES = [0, -90, 90, 0, 90, 0] as const;
const kukaSources = (family: string): string[] => ["KUKA robot descriptions, the robot files KUKA publishes for ROS 2", `Product page ${family}`];
const SPIN = [-350, 350] as const;
const KR_CYBERTECH_20: FactoryArm = {
    model: kukaModelEnum.kr20_r1810_2, payload: 20, reach: 1.813, height: 0.52, shoulderOffset: 0.16, upperArm: 0.78, elbowOffset: 0.15, forearm: 0.86, flange: 0.153,
    turns: [[-185, 185], [-185, 65], [-138, 175], SPIN, [-130, 130], SPIN], speeds: [200, 171.59, 190, 430, 430, 630], sources: kukaSources("KR CYBERTECH"),
};
const KR_IONTEC = { height: 0.575, shoulderOffset: 0.175, elbowOffset: 0.05, forearm: 1.035, flange: 0.185, sources: kukaSources("KR IONTEC") } as const;
const KR_IONTEC_50: FactoryArm = { ...KR_IONTEC, model: kukaModelEnum.kr50_r2500, payload: 50, reach: 2.501, upperArm: 1.29, turns: [[-185, 185], [-175, 60], [-120, 170], [-180, 180], [-125, 125], SPIN], speeds: [175, 157.98, 175, 250, 250, 360] };
const KR_IONTEC_70: FactoryArm = { ...KR_IONTEC, model: kukaModelEnum.kr70_r2100, payload: 70, reach: 2.101, upperArm: 0.89, turns: [[-185, 185], [-175, 60], [-120, 165], [-180, 180], [-125, 125], SPIN], speeds: [180, 157.98, 160, 230, 230, 320] };
const KR_QUANTEC = { height: 0.645, shoulderOffset: 0.33, elbowOffset: 0.115, sources: kukaSources("KR QUANTEC") } as const;
const KR_QUANTEC_120: FactoryArm = { ...KR_QUANTEC, model: kukaModelEnum.kr120_r2700_2, payload: 120, reach: 2.701, upperArm: 1.15, forearm: 1.22, flange: 0.215, turns: [[-185, 185], [-140, -5], [-120, 168], SPIN, [-125, 125], SPIN], speeds: [116.8, 111.45, 119.36, 190, 180, 260] };
const KR_QUANTEC_210: FactoryArm = { ...KR_QUANTEC, model: kukaModelEnum.kr210_r3100_2, payload: 210, reach: 3.1, upperArm: 1.35, forearm: 1.42, flange: 0.24, turns: [[-185, 185], [-140, -5], [-120, 168], SPIN, [-122.5, 122.5], SPIN], speeds: [105, 94, 100, 136, 129, 206] };
const KR_QUANTEC_300: FactoryArm = { ...KR_QUANTEC, model: kukaModelEnum.kr300_r2700_2, payload: 300, reach: 2.701, upperArm: 1.15, forearm: 1.22, flange: 0.24, turns: [[-185, 185], [-140, -5], [-120, 168], SPIN, [-122.5, 122.5], SPIN], speeds: [105, 101, 107, 140, 113, 180] };
const KR_FORTEC = { height: 0.86, shoulderOffset: 0.5, elbowOffset: 0.18, forearm: 1.0345, flange: 0.305, turns: [[-185, 185], [-130, 20], [-100, 165], SPIN, [-120, 120], SPIN], sources: kukaSources("KR FORTEC ultra") } as const;
const KR_FORTEC_560: FactoryArm = { ...KR_FORTEC, model: kukaModelEnum.kr560_r3100_2, payload: 560, reach: 3.1, upperArm: 1.55, speeds: [90, 80, 75, 90, 90, 130] };
const KR_FORTEC_800: FactoryArm = { ...KR_FORTEC, model: kukaModelEnum.kr800_r2800_2, payload: 800, reach: 2.8, upperArm: 1.25, speeds: [80, 60, 60, 90, 80, 130] };
export const KUKA_ARMS = [KR_CYBERTECH_20, KR_IONTEC_50, KR_IONTEC_70, KR_QUANTEC_120, KR_QUANTEC_210, KR_QUANTEC_300, KR_FORTEC_560, KR_FORTEC_800];

export const ABB = "ABB";
export const FACTORY_VALUES = [0, 0, 0, 0, 90, 0] as const;
const IRB_120: FactoryArm = {
    model: abbModelEnum.irb120, payload: 3, reach: 0.58, height: 0.29, shoulderOffset: 0, upperArm: 0.27, elbowOffset: 0.07, forearm: 0.302, flange: 0.072,
    turns: [[-165, 165], [-110, 110], [-110, 70], [-160, 160], [-120, 120], [-400, 400]], speeds: [250, 250, 250, 320, 320, 420],
    sources: ["Product specification IRB 120, 3HAC035960-001, revision H", "Data sheet IRB 120, ROBO149EN_D, revision J"],
};
const IRB_1200 = {
    height: 0.399, shoulderOffset: 0, elbowOffset: 0.042, flange: 0.082, speeds: [288, 240, 300, 400, 405, 600],
    sources: ["Data sheet IRB 1200, 9AKK106103A6066", "IRB 1200 Overview, May 2017"],
} as const;
const IRB_1200_5: FactoryArm = { ...IRB_1200, model: abbModelEnum.irb1200_5_90, payload: 5, reach: 0.901, upperArm: 0.448, forearm: 0.451, turns: [[-170, 170], [-100, 130], [-200, 70], [-270, 270], [-130, 130], [-400, 400]] };
const IRB_1200_7: FactoryArm = { ...IRB_1200, model: abbModelEnum.irb1200_7_70, payload: 7, reach: 0.703, upperArm: 0.35, forearm: 0.351, turns: [[-170, 170], [-100, 135], [-200, 70], [-270, 270], [-130, 130], [-400, 400]] };
const IRB_6700 = {
    height: 0.78, shoulderOffset: 0.32, elbowOffset: 0.2, flange: 0.2,
    turns: [[-170, 170], [-65, 85], [-180, 70], [-300, 300], [-130, 130], [-360, 360]],
    sources: ["Product specification IRB 6700, 3HAC044265-001, revision N"],
} as const;
const IRB_6700_150: FactoryArm = { ...IRB_6700, model: abbModelEnum.irb6700_150_320, payload: 150, reach: 3.2, upperArm: 1.28, forearm: 1.5925, speeds: [100, 90, 90, 170, 120, 190] };
const IRB_6700_200: FactoryArm = { ...IRB_6700, model: abbModelEnum.irb6700_200_260, payload: 200, reach: 2.6, upperArm: 1.125, forearm: 1.1425, speeds: [110, 110, 110, 190, 150, 210] };
const IRB_6700_235: FactoryArm = { ...IRB_6700, model: abbModelEnum.irb6700_235_265, payload: 235, reach: 2.65, upperArm: 1.135, forearm: 1.1825, speeds: [100, 90, 90, 170, 120, 190] };
export const FACTORY_ARMS = [IRB_120, IRB_1200_5, IRB_1200_7, IRB_6700_150, IRB_6700_200, IRB_6700_235];

export const IRB_910SC = {
    forearm: 0.25, armHeight: 0.1992, forearmRise: 0.0585, quillDrop: -0.0375, values: [-45, 90, -0.09, 0],
    limits: [[-140, 140], [-150, 150], [-0.18, 0], [-400, 400]], speeds: [415, 659, 1, 2400],
    sources: ["Product specification IRB 910SC, 3HAC056431-001, revision E"],
} as const;
const IRB_910SC_450: FlatArm = { model: abbModelEnum.irb910sc_3_45, payload: 3, reach: 0.45, upperArm: 0.2 };
const IRB_910SC_550: FlatArm = { model: abbModelEnum.irb910sc_3_55, payload: 3, reach: 0.55, upperArm: 0.3 };
const IRB_910SC_650: FlatArm = { model: abbModelEnum.irb910sc_3_65, payload: 3, reach: 0.65, upperArm: 0.4 };
export const FLAT_ARMS = [IRB_910SC_450, IRB_910SC_550, IRB_910SC_650];

const XARM_WRIST = [{ d: 0.3425, alpha: 90, limits: [-360, 360] }, { a: 0.076, alpha: -90, limits: [-97, 180], value: 90 }, { d: 0.097, limits: [-360, 360] }] as const;
export const XARM = { maker: "UFACTORY", speed: 180, sources: ["Kinematic and dynamic parameters of the UFACTORY xArm series", "xArm technical specifications"] } as const;
const XARM_6 = {
    model: ufactoryModelEnum.xArm6, payload: 5, reach: 0.7,
    rows: [
        { d: 0.267, alpha: -90, limits: [-360, 360] },
        { a: 0.28948866, theta: -79.34995064, limits: [-117, 116] },
        { a: 0.0775, alpha: -90, theta: 79.34995064, limits: [-219, 10], value: -90 },
        ...XARM_WRIST,
    ],
} as const;
const XARM_7 = {
    model: ufactoryModelEnum.xArm7, payload: 3.5, reach: 0.7,
    rows: [
        { d: 0.267, alpha: -90, limits: [-360, 360] },
        { alpha: 90, limits: [-117, 116] },
        { d: 0.293, a: 0.0525, alpha: 90, limits: [-360, 360] },
        { a: 0.0775, alpha: 90, limits: [-6, 225], value: 90 },
        ...XARM_WRIST,
    ],
} as const;
export const X_ARMS = [XARM_6, XARM_7] as const;

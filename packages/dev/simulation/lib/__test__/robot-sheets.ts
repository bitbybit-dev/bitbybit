import { Simulation } from "../api/inputs/simulation-inputs";
import type { RobotSheet, Turn } from "./robot-sheet-types";

const { universalRobotsModelEnum, frankaModelEnum, kukaModelEnum, abbModelEnum, ufactoryModelEnum } = Simulation;

const ENDLESS: Turn = [-Infinity, Infinity];
const TURNS: Turn[] = Array.from({ length: 6 }, () => [-360, 360]);
const universalSheets = (name: string): string[] => ["DH parameters for calculations of kinematics and dynamics", `${name} technical data sheet`];

const UNIVERSAL = { maker: "Universal Robots", limits: TURNS, values: [20, -70, 60, -40, 50, 10], normal: [-0.2429, -0.7724, 0.5868], direction: [0.7654, -0.5242, -0.3733] } satisfies Partial<RobotSheet>;
const KUKA = {
    maker: "KUKA", sources: ["Brochure LBR iiwa"], limits: [[-170, 170], [-120, 120], [-170, 170], [-120, 120], [-170, 170], [-120, 120], [-175, 175]],
    values: [10, 20, 30, -40, 50, 60, 70], normal: [0.1362, 0.9871, -0.0844], direction: [-0.865, 0.16, 0.4757],
} satisfies Partial<RobotSheet>;
const KUKA_ARM = { maker: "KUKA", values: [20, -60, 70, 30, 40, 50], normal: [0.5082, -0.527, -0.6812], direction: [-0.7006, -0.713, 0.029] } satisfies Partial<RobotSheet>;
const kukaFiles = (family: string): string[] => ["KUKA robot descriptions, the robot files KUKA publishes for ROS 2", `Product page ${family}`];
const ABB_ARM = { maker: "ABB", values: [20, 30, -40, 50, 60, 70], normal: [0.3266, 0.8249, -0.4614], direction: [-0.625, 0.5547, 0.5492] } satisfies Partial<RobotSheet>;
const IRB_1200 = { ...ABB_ARM, speeds: [288, 240, 300, 400, 405, 600], sources: ["Data sheet IRB 1200, 9AKK106103A6066", "IRB 1200 Overview, May 2017"] } satisfies Partial<RobotSheet>;
const IRB_1200_WRIST: Turn[] = [[-200, 70], [-270, 270], [-130, 130], [-400, 400]];
const IRB_6700 = {
    ...ABB_ARM, sources: ["Product specification IRB 6700, 3HAC044265-001, revision N"], limits: [[-170, 170], [-65, 85], [-180, 70], [-300, 300], [-130, 130], [-360, 360]],
} satisfies Partial<RobotSheet>;
const IRB_910SC = {
    maker: "ABB", sources: ["Product specification IRB 910SC, 3HAC056431-001, revision E"], speeds: [415, 659, 1, 2400], limits: [[-140, 140], [-150, 150], [-0.18, 0], [-400, 400]],
    values: [20, 50, -0.1, 60], normal: [0, 0, -1], direction: [0.9848, 0.1736, 0],
} satisfies Partial<RobotSheet>;
const UFACTORY = { maker: "UFACTORY", sources: ["Kinematic and dynamic parameters of the UFACTORY xArm series", "xArm technical specifications"] } satisfies Partial<RobotSheet>;
const XARM_WRIST: Turn[] = [[-360, 360], [-97, 180], [-360, 360]];

export const ROBOT_SHEETS: readonly RobotSheet[] = [
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur3e, payload: 3, reach: 0.54, speeds: [180, 180, 180, 360, 360, 360], sources: universalSheets("UR3e"), limits: [...TURNS.slice(0, -1), ENDLESS], place: [-314.56, -316.95, 416.92] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur5e, payload: 5, reach: 0.85, speeds: [180, 180, 180, 180, 180, 180], sources: universalSheets("UR5e"), place: [-549.91, -410.14, 624.34] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur7e, payload: 7.5, reach: 0.92, speeds: [180, 180, 180, 180, 180, 180], sources: universalSheets("UR7e"), place: [-549.91, -410.14, 624.34] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur8Long, payload: 8, reach: 1.75, speeds: [180, 180, 240, 300, 300, 300], sources: universalSheets("UR8 Long"), place: [-1020.89, -663.77, 1184.1] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur10e, payload: 12.5, reach: 1.3, speeds: [120, 120, 180, 180, 180, 180], sources: universalSheets("UR10e"), place: [-780.86, -549.26, 847.05] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur12e, payload: 12.5, reach: 1.3, speeds: [120, 120, 180, 180, 180, 180], sources: universalSheets("UR12e"), place: [-780.86, -549.26, 847.05] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur15, payload: 15, reach: 1.3, speeds: [180, 180, 240, 300, 300, 300], sources: universalSheets("UR15"), place: [-756.4, -567.5, 913.39] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur16e, payload: 16, reach: 0.9, speeds: [120, 120, 180, 180, 180, 180], sources: universalSheets("UR16e"), place: [-541.92, -462.29, 684.12] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur18, payload: 18, reach: 0.95, speeds: [180, 180, 240, 300, 300, 300], sources: universalSheets("UR18"), place: [-536.7, -487.54, 720.47] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur20, payload: 20, reach: 1.75, speeds: [120, 120, 150, 210, 210, 210], sources: universalSheets("UR20"), place: [-1034.79, -696.08, 1161] },
    { ...UNIVERSAL, model: universalRobotsModelEnum.ur30, payload: 30, reach: 1.3, speeds: [120, 120, 150, 210, 210, 210], sources: universalSheets("UR30"), place: [-754.26, -593.98, 910.5] },
    {
        model: frankaModelEnum.frankaResearch3, maker: "Franka Robotics", payload: 3, reach: 0.855, speeds: [150, 150, 150, 150, 301, 239, 301],
        limits: [[-166, 166], [-105, 105], [-166, 166], [-176, -7], [-165, 165], [25, 265], [-175, 175]],
        sources: ["Control Interface Specification and Robot Limits, Franka Research 3", "Datasheet Franka Research 3, R02212, release 2.6"],
        values: [10, 20, 30, -100, 40, 120, 50], place: [498.3, 418.1, 416.7], normal: [-0.321, 0.6244, -0.7121], direction: [0.7334, -0.3118, -0.6041],
    },
    { ...KUKA, model: kukaModelEnum.lbrIiwa7, payload: 7, reach: 0.8, speeds: [98, 98, 100, 130, 140, 180, 180], place: [438.83, 329.27, 917.03] },
    { ...KUKA, model: kukaModelEnum.lbrIiwa14, payload: 14, reach: 0.82, speeds: [85, 85, 100, 75, 130, 135, 135], place: [445.57, 330.45, 955.82] },
    { ...KUKA_ARM, model: kukaModelEnum.kr20_r1810_2, payload: 20, reach: 1.813, speeds: [200, 171.59, 190, 430, 430, 630], sources: kukaFiles("KR CYBERTECH"), limits: [[-185, 185], [-185, 65], [-138, 175], [-350, 350], [-130, 130], [-350, 350]], place: [1414.91, -567.32, 1089.65] },
    { ...KUKA_ARM, model: kukaModelEnum.kr50_r2500, payload: 50, reach: 2.501, speeds: [175, 157.98, 175, 250, 250, 360], sources: kukaFiles("KR IONTEC"), limits: [[-185, 185], [-175, 60], [-120, 170], [-180, 180], [-125, 125], [-350, 350]], place: [1830.52, -729.53, 1435.66] },
    { ...KUKA_ARM, model: kukaModelEnum.kr70_r2100, payload: 70, reach: 2.101, speeds: [180, 157.98, 160, 230, 230, 320], sources: kukaFiles("KR IONTEC"), limits: [[-185, 185], [-175, 60], [-120, 165], [-180, 180], [-125, 125], [-350, 350]], place: [1642.58, -661.12, 1089.25] },
    { ...KUKA_ARM, model: kukaModelEnum.kr120_r2700_2, payload: 120, reach: 2.701, speeds: [116.8, 111.45, 119.36, 190, 180, 260], sources: kukaFiles("KR QUANTEC"), limits: [[-185, 185], [-140, -5], [-120, 168], [-350, 350], [-125, 125], [-350, 350]], place: [2107.45, -840.58, 1395.87] },
    { ...KUKA_ARM, model: kukaModelEnum.kr210_r3100_2, payload: 210, reach: 3.1, speeds: [105, 94, 100, 136, 129, 206], sources: kukaFiles("KR QUANTEC"), limits: [[-185, 185], [-140, -5], [-120, 168], [-350, 350], [-122.5, 122.5], [-350, 350]], place: [2399.2, -955.32, 1517.31] },
    { ...KUKA_ARM, model: kukaModelEnum.kr300_r2700_2, payload: 300, reach: 2.701, speeds: [105, 101, 107, 140, 113, 180], sources: kukaFiles("KR QUANTEC"), limits: [[-185, 185], [-140, -5], [-120, 168], [-350, 350], [-122.5, 122.5], [-350, 350]], place: [2120.15, -853.76, 1378.83] },
    { ...KUKA_ARM, model: kukaModelEnum.kr560_r3100_2, payload: 560, reach: 3.1, speeds: [90, 80, 75, 90, 90, 130], sources: kukaFiles("KR FORTEC ultra"), limits: [[-185, 185], [-130, 20], [-100, 165], [-350, 350], [-120, 120], [-350, 350]], place: [2339.81, -955.94, 1992.19] },
    { ...KUKA_ARM, model: kukaModelEnum.kr800_r2800_2, payload: 800, reach: 2.8, speeds: [80, 60, 60, 90, 80, 130], sources: kukaFiles("KR FORTEC ultra"), limits: [[-185, 185], [-130, 20], [-100, 165], [-350, 350], [-120, 120], [-350, 350]], place: [2198.86, -904.63, 1732.38] },
    { ...ABB_ARM, model: abbModelEnum.irb120, payload: 3, reach: 0.58, speeds: [250, 250, 250, 320, 320, 420], limits: [[-165, 165], [-110, 110], [-110, 70], [-160, 160], [-120, 120], [-400, 400]], sources: ["Product specification IRB 120, 3HAC035960-001, revision H", "Data sheet IRB 120, ROBO149EN_D, revision J"], place: [418.43, 203.13, 611.99] },
    { ...IRB_1200, model: abbModelEnum.irb1200_5_90, payload: 5, reach: 0.901, limits: [[-170, 170], [-100, 130], ...IRB_1200_WRIST], place: [647.79, 293.67, 868.82] },
    { ...IRB_1200, model: abbModelEnum.irb1200_7_70, payload: 7, reach: 0.703, limits: [[-170, 170], [-100, 135], ...IRB_1200_WRIST], place: [509.2, 243.22, 766.59] },
    { ...IRB_6700, model: abbModelEnum.irb6700_150_320, payload: 150, reach: 3.2, speeds: [100, 90, 90, 170, 120, 190], place: [2408.52, 1017.83, 2269.73] },
    { ...IRB_6700, model: abbModelEnum.irb6700_200_260, payload: 200, reach: 2.6, speeds: [110, 110, 110, 190, 150, 210], place: [1919.26, 839.75, 2057.36] },
    { ...IRB_6700, model: abbModelEnum.irb6700_235_265, payload: 235, reach: 2.65, speeds: [100, 90, 90, 170, 120, 190], place: [1960.98, 854.93, 2072.96] },
    { ...IRB_910SC, model: abbModelEnum.irb910sc_3_45, payload: 3, reach: 0.45, place: [273.44, 303.33, 120.2] },
    { ...IRB_910SC, model: abbModelEnum.irb910sc_3_55, payload: 3, reach: 0.55, place: [367.41, 337.53, 120.2] },
    { ...IRB_910SC, model: abbModelEnum.irb910sc_3_65, payload: 3, reach: 0.65, place: [461.38, 371.73, 120.2] },
    {
        ...UFACTORY, model: ufactoryModelEnum.xArm6, payload: 5, reach: 0.7, speeds: [180, 180, 180, 180, 180, 180], limits: [[-360, 360], [-117, 116], [-219, 10], ...XARM_WRIST],
        values: [20, 30, -40, 50, 60, 70], place: [284.05, 140.89, 45.08], normal: [-0.6605, 0.4656, -0.5891], direction: [-0.2647, -0.8785, -0.3976],
    },
    {
        ...UFACTORY, model: ufactoryModelEnum.xArm7, payload: 3.5, reach: 0.7, speeds: [180, 180, 180, 180, 180, 180, 180], limits: [[-360, 360], [-117, 116], [-360, 360], [-6, 225], ...XARM_WRIST],
        values: [10, 20, 30, 40, 50, 60, 70], place: [243.18, 268.25, 135.07], normal: [-0.7313, 0.4011, -0.5516], direction: [0.0443, -0.7791, -0.6253],
    },
];

import { Simulation } from "../api/inputs/simulation-inputs";
import type { ArmStrength, LinkWeightRow } from "./strength-types";

const { universalRobotsModelEnum, frankaModelEnum, kukaModelEnum, abbModelEnum, ufactoryModelEnum } = Simulation;

export const MAKER_GIVE = 0.1;
export const STRONGER = 2;
export const HELD_OUT = 0.15;
export const GRAVITY = 9.81;

export const SIX_AXIS_SHARES = [0.32, 0.22, 0.18, 0.045, 0.02, 0.01] as const;
export const COBOT_SHARES = [0.18, 0.39, 0.14, 0.065, 0.065, 0.02] as const;
export const SCARA_SHARES = [0.2, 0.2, 0.04] as const;
export const DELTA_WEIGHTS = { arm: 0.05, pin: 0.001, rod: 0.005, platform: 0.02, quick: 4 } as const;
const SEVEN_AXIS_SHARES = [0.19, 0.21, 0.115, 0.115, 0.115, 0.06, 0.04] as const;
const FLAT_SHARES = [0.2, 0.25, 0.03, 0.02] as const;

const UNIVERSAL_TORQUES = ["Max. joint torques"];
const UR5E: ArmStrength = {
    torques: [150, 150, 150, 28, 28, 28], sources: UNIVERSAL_TORQUES,
    links: [[3.761, 0, -0.02561, 0.00193], [8.058, 0.2125, 0, 0.11336], [2.846, 0.15, 0, 0.0265], [1.37, 0, -0.0018, 0.01634], [1.3, 0, 0.0018, 0.01634], [0.365, 0, 0, -0.001159]],
};
const UR10E: ArmStrength = {
    torques: [330, 330, 150, 54, 54, 54], sources: UNIVERSAL_TORQUES,
    links: [[7.369, 0.021, 0, 0.027], [13.051, 0.38, 0, 0.158], [3.989, 0.24, 0, 0.068], [2.1, 0, 0.007, 0.018], [1.98, 0, 0.007, 0.018], [0.615, 0, 0, -0.026]],
};
const LARGE_SHOULDER: LinkWeightRow = [9.9883, 0.000024, -0.033309, 0.025304];
const LARGE_WRIST: readonly LinkWeightRow[] = [[2.089, 0.000025, -0.019695, 0.016413], [2.0869, 0.000025, 0.01996, 0.015886], [1.0666, -0.000018, -0.000112, -0.053397]];
const LARGE = { torques: [433, 433, 204, 70, 70, 70], sources: UNIVERSAL_TORQUES } as const;
const HEAVY = { torques: [738, 738, 433, 107, 107, 107], sources: UNIVERSAL_TORQUES } as const;

const BALANCED = [1] as const;
const KUKA_FILES = ["kuka_robot_descriptions, github.com/kuka-ros/kuka_robot_descriptions"];
const KR_IONTEC_SHOULDER = [0.0386, -0.0346, 0.101] as const;
const KR_QUANTEC_SHOULDER: LinkWeightRow = [367.37, 0.0283, 0.0111, 0.1041];
const KR_QUANTEC_WRIST: readonly LinkWeightRow[] = [[47.9428, 0, 0.03, 0.1716], [23.6876, -0.0002, 0.0624, 0.0424], [12.2457, 0, 0, 0.0451]];
const KR_FORTEC_SHOULDER: LinkWeightRow = [557.48, 0.0812, 0.0086, 0.1033];
const KR_FORTEC_WRIST: readonly LinkWeightRow[] = [[97.442, 0, 0.0423, 0.1407], [53.6088, 0, 0.0681, 0.0358], [32.02, 0, 0, 0.0696]];

const OWN_DATA_SHEET: readonly string[] = [];
const abb = (mass: number, shares: readonly number[] = SIX_AXIS_SHARES): ArmStrength => ({ mass, shares, sources: OWN_DATA_SHEET });

const XARM_FILES = ["xarm_description, github.com/xArm-Developer/xarm_ros2"];

export const STRENGTHS: Readonly<Record<string, ArmStrength>> = {
    [universalRobotsModelEnum.ur3e]: {
        torques: [54, 54, 28, 9, 9, 9], sources: UNIVERSAL_TORQUES,
        links: [[1.98, 0, -0.02, 0], [3.4445, 0.13, 0, 0.1157], [1.437, 0.05, 0, 0.0238], [0.871, 0, 0, 0.01], [0.805, 0, 0, 0.01], [0.261, 0, 0, -0.02]],
    },
    [universalRobotsModelEnum.ur5e]: UR5E,
    [universalRobotsModelEnum.ur7e]: UR5E,
    [universalRobotsModelEnum.ur8Long]: { ...LARGE, links: [LARGE_SHOULDER, [17.0738, 0.565429, -0.000074, 0.19542], [7.6393, 0.416102, 0.000058, 0.065663], ...LARGE_WRIST] },
    [universalRobotsModelEnum.ur10e]: UR10E,
    [universalRobotsModelEnum.ur12e]: UR10E,
    [universalRobotsModelEnum.ur15]: { ...LARGE, links: [LARGE_SHOULDER, [14.9255, 0.419009, -0.000083, 0.192787], [6.1015, 0.305471, 0.000019, 0.070552], ...LARGE_WRIST] },
    [universalRobotsModelEnum.ur16e]: {
        torques: [330, 330, 150, 54, 54, 54], sources: UNIVERSAL_TORQUES,
        links: [[7.369, 0, -0.016, 0.03], [10.45, 0.302, 0, 0.16], [4.321, 0.194, 0, 0.065], [2.18, 0, -0.009, 0.011], [2.033, 0, 0.018, 0.012], [0.907, 0, 0, -0.044]],
    },
    [universalRobotsModelEnum.ur18]: { ...LARGE, links: [LARGE_SHOULDER, [14.2009, 0.308664, -0.000088, 0.190204], [5.52, 0.199652, 0.000021, 0.073101], ...LARGE_WRIST] },
    [universalRobotsModelEnum.ur20]: { ...HEAVY, links: [[16.343, 0, -0.061, 0.0062], [29.632, 0.5226, 0, 0.2098], [7.879, 0.3234, 0, 0.0604], [3.054, 0, -0.0026, 0.0393], [3.126, 0, 0.0024, 0.0379], [0.846, 0, -0.0003, -0.0318]] },
    [universalRobotsModelEnum.ur30]: { ...HEAVY, links: [[16.343, -0.0001, -0.06, 0.0069], [28.542, 0.3894, 0, 0.2103], [7.156, 0.2257, 0, 0.0629], [3.054, 0, -0.0048, 0.0353], [3.126, 0, 0.0046, 0.0341], [0.926, 0, 0, -0.0293]] },
    [frankaModelEnum.frankaResearch3]: {
        torques: [87, 87, 87, 87, 12, 12, 12], sources: ["franka_description, github.com/frankarobotics/franka_description"],
        links: [[2.9275, 0, -0.0181, -0.0386], [2.9355, 0.0032, -0.0743, 0.0088], [2.2449, 0.0407, -0.0048, -0.029], [2.6156, -0.0459, 0.063, -0.0085], [2.3271, -0.0016, 0.0293, -0.0973], [1.817, 0.0597, -0.041, -0.0102], [0.6271, 0.0045, 0.0086, -0.1232]],
    },
    [kukaModelEnum.lbrIiwa7]: { mass: 23.9, shares: SEVEN_AXIS_SHARES, torques: [176, 176, 110, 110, 110, 40, 40], sources: OWN_DATA_SHEET },
    [kukaModelEnum.lbrIiwa14]: { mass: 29.9, shares: SEVEN_AXIS_SHARES, torques: [320, 320, 176, 176, 110, 40, 40], sources: OWN_DATA_SHEET },
    [kukaModelEnum.kr20_r1810_2]: {
        torques: [1809.6, 1569.1, 792.7, 249.1, 238.9, 104.6], sources: KUKA_FILES,
        links: [[84.207, 0.0505, -0.0224, 0.0761], [55.407, 0.3012, 0, -0.065], [35.648, 0, 0.1094, 0.045], [16.428, 0, 0, 0.1096], [0.001, 0, 0, 0], [0.001, 0, 0, 0]],
    },
    [kukaModelEnum.kr50_r2500]: {
        torques: [5528.9, 5104.3, 1441.9, 535.6, 483.5, 338.5], sources: KUKA_FILES,
        links: [[175.205, ...KR_IONTEC_SHOULDER], [131.16, 0.4824, 0.0019, -0.1699], [76.987, 0.0206, 0.0313, -0.0027], [36.9371, 0.0002, 0.0245, 0.3145], [16.209, -0.0005, 0.0339, -0.0084], [3.62, -0.0039, 0, 0.0345]],
    },
    [kukaModelEnum.kr70_r2100]: {
        torques: [5528.9, 4629.9, 1783.3, 645.5, 583, 339.2], sources: KUKA_FILES,
        links: [[175.325, ...KR_IONTEC_SHOULDER], [110.245, 0.3191, 0.0011, -0.1449], [77.21, 0.0206, 0.032, -0.0028], [37.4721, 0.0002, 0.0243, 0.3169], [16.864, -0.0005, 0.0335, -0.0064], [3.915, -0.0036, 0, 0.0348]],
    },
    [kukaModelEnum.kr120_r2700_2]: {
        torques: [7290, 8910, 7759.5, 2462.4, 1491.7, 908.4], sources: KUKA_FILES,
        links: [[363.07, 0.0288, 0.0119, 0.1054], [232.06, 0.4869, -0.0019, -0.1896], [181.83, 0.0745, 0.1908, -0.0425], [42.4118, 0, 0.0192, 0.1941], [16.9917, -0.0003, 0.0622, 0.0302], [6.6, 0, 0, 0.042]],
    },
    [kukaModelEnum.kr210_r3100_2]: {
        torques: [7290, 8910, 7251.3, 2356.1, 2358.4, 1508.8], unlimited: BALANCED, sources: KUKA_FILES,
        links: [KR_QUANTEC_SHOULDER, [250.56, 0.5779, -0.0014, -0.1976], [206.53, 0.0786, 0.2458, -0.0352], ...KR_QUANTEC_WRIST],
    },
    [kukaModelEnum.kr300_r2700_2]: {
        torques: [7290, 9600, 7087.1, 2258.9, 2261.2, 1461.1], unlimited: BALANCED, sources: KUKA_FILES,
        links: [KR_QUANTEC_SHOULDER, [232.06, 0.4869, -0.0019, -0.1896], [191.53, 0.0755, 0.1727, -0.0379], ...KR_QUANTEC_WRIST],
    },
    [kukaModelEnum.kr560_r3100_2]: {
        torques: [15000, 17880, 15315.3, 4847.1, 4853, 2675.4], unlimited: BALANCED, sources: KUKA_FILES,
        links: [KR_FORTEC_SHOULDER, [740.23, 0.6733, -0.0067, 0.0221], [241.307, 0.1224, 0.1293, -0.0052], ...KR_FORTEC_WRIST],
    },
    [kukaModelEnum.kr800_r2800_2]: {
        torques: [15000, 17880, 15009.5, 5754.4, 5724.3, 2810.8], unlimited: BALANCED, sources: KUKA_FILES,
        links: [KR_FORTEC_SHOULDER, [713.754, 0.5452, -0.0079, 0.0358], [500.646, 0.0933, -0.2353, -0.0097], ...KR_FORTEC_WRIST],
    },
    [abbModelEnum.irb120]: abb(25),
    [abbModelEnum.irb1200_5_90]: abb(54),
    [abbModelEnum.irb1200_7_70]: abb(52),
    [abbModelEnum.irb6700_150_320]: abb(1280),
    [abbModelEnum.irb6700_200_260]: abb(1205),
    [abbModelEnum.irb6700_235_265]: abb(1250),
    [abbModelEnum.irb910sc_3_45]: abb(24.5, FLAT_SHARES),
    [abbModelEnum.irb910sc_3_55]: abb(25, FLAT_SHARES),
    [abbModelEnum.irb910sc_3_65]: abb(25.5, FLAT_SHARES),
    [ufactoryModelEnum.xArm6]: {
        torques: [163.2, 163.2, 81.6, 81.6, 30.6, 30.6], sources: XARM_FILES,
        links: [[2.3814, 0.0002, 0.0124, 0.0295], [2.2675, -0.0584, -0.004, 0.035], [1.875, -0.0071, -0.0107, 0.1163], [1.3192, -0.0002, -0.0229, -0.018], [1.3385, -0.0109, -0.0031, 0.031], [0.17, 0, -0.0068, -0.011]],
    },
    [ufactoryModelEnum.xArm7]: {
        torques: [163.2, 163.2, 81.6, 81.6, 81.6, 30.6, 30.6], sources: XARM_FILES,
        links: [[2.382, -0.0002, 0.0123, 0.029], [1.869, 0.0002, 0.0173, 0.1286], [1.6383, -0.0059, -0.0077, 0.0246], [1.7269, -0.007, 0.012, 0.1158], [1.3203, -0.0003, -0.026, -0.016], [1.325, -0.0113, -0.0214, 0.0328], [0.17, 0, -0.0068, -0.011]],
    },
};

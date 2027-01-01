import { Simulation } from "../api/inputs/simulation-inputs";
import type { StrengthSheet } from "./robot-sheet-types";

const { universalRobotsModelEnum, frankaModelEnum, kukaModelEnum, abbModelEnum, ufactoryModelEnum } = Simulation;

const UNIVERSAL = ["Max. joint torques"];
const FRANKA = ["franka_description, github.com/frankarobotics/franka_description"];
const KUKA = ["kuka_robot_descriptions, github.com/kuka-ros/kuka_robot_descriptions"];
const OWN_DATA_SHEET: string[] = [];
const XARM = ["xarm_description, github.com/xArm-Developer/xarm_ros2"];

export const ROBOT_STRENGTHS: Readonly<Record<string, StrengthSheet>> = {
    [universalRobotsModelEnum.ur3e]: { torques: [54, 54, 28, 9, 9, 9], movingMass: 8.7985, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur5e]: { torques: [150, 150, 150, 28, 28, 28], movingMass: 17.7, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur7e]: { torques: [150, 150, 150, 28, 28, 28], movingMass: 17.7, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur8Long]: { torques: [433, 433, 204, 70, 70, 70], movingMass: 39.9439, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur10e]: { torques: [330, 330, 150, 54, 54, 54], movingMass: 29.104, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur12e]: { torques: [330, 330, 150, 54, 54, 54], movingMass: 29.104, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur15]: { torques: [433, 433, 204, 70, 70, 70], movingMass: 36.2578, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur16e]: { torques: [330, 330, 150, 54, 54, 54], movingMass: 27.26, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur18]: { torques: [433, 433, 204, 70, 70, 70], movingMass: 34.9517, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur20]: { torques: [738, 738, 433, 107, 107, 107], movingMass: 60.88, sources: UNIVERSAL },
    [universalRobotsModelEnum.ur30]: { torques: [738, 738, 433, 107, 107, 107], movingMass: 59.147, sources: UNIVERSAL },
    [frankaModelEnum.frankaResearch3]: { torques: [87, 87, 87, 87, 12, 12, 12], movingMass: 15.4947, sources: FRANKA },
    [kukaModelEnum.lbrIiwa7]: { torques: [176, 176, 110, 110, 110, 40, 40], movingMass: 20.1955, sources: OWN_DATA_SHEET },
    [kukaModelEnum.lbrIiwa14]: { torques: [320, 320, 176, 176, 110, 40, 40], movingMass: 25.2655, sources: OWN_DATA_SHEET },
    [kukaModelEnum.kr20_r1810_2]: { torques: [1809.6, 1569.1, 792.7, 249.1, 238.9, 104.6], movingMass: 191.692, sources: KUKA },
    [kukaModelEnum.kr50_r2500]: { torques: [5528.9, 5104.3, 1441.9, 535.6, 483.5, 338.5], movingMass: 440.118, sources: KUKA },
    [kukaModelEnum.kr70_r2100]: { torques: [5528.9, 4629.9, 1783.3, 645.5, 583, 339.2], movingMass: 421.031, sources: KUKA },
    [kukaModelEnum.kr120_r2700_2]: { torques: [7290, 8910, 7759.5, 2462.4, 1491.7, 908.4], movingMass: 842.964, sources: KUKA },
    [kukaModelEnum.kr210_r3100_2]: { torques: [7290, 8910, 7251.3, 2356.1, 2358.4, 1508.8], movingMass: 908.336, sources: KUKA },
    [kukaModelEnum.kr300_r2700_2]: { torques: [7290, 9600, 7087.1, 2258.9, 2261.2, 1461.1], movingMass: 874.836, sources: KUKA },
    [kukaModelEnum.kr560_r3100_2]: { torques: [15000, 17880, 15315.3, 4847.1, 4853, 2675.4], movingMass: 1722.09, sources: KUKA },
    [kukaModelEnum.kr800_r2800_2]: { torques: [15000, 17880, 15009.5, 5754.4, 5724.3, 2810.8], movingMass: 1954.95, sources: KUKA },
    [abbModelEnum.irb120]: { movingMass: 19.875, sources: OWN_DATA_SHEET },
    [abbModelEnum.irb1200_5_90]: { movingMass: 42.93, sources: OWN_DATA_SHEET },
    [abbModelEnum.irb1200_7_70]: { movingMass: 41.34, sources: OWN_DATA_SHEET },
    [abbModelEnum.irb6700_150_320]: { movingMass: 1017.6, sources: OWN_DATA_SHEET },
    [abbModelEnum.irb6700_200_260]: { movingMass: 957.975, sources: OWN_DATA_SHEET },
    [abbModelEnum.irb6700_235_265]: { movingMass: 993.75, sources: OWN_DATA_SHEET },
    [abbModelEnum.irb910sc_3_45]: { movingMass: 12.25, sources: OWN_DATA_SHEET },
    [abbModelEnum.irb910sc_3_55]: { movingMass: 12.5, sources: OWN_DATA_SHEET },
    [abbModelEnum.irb910sc_3_65]: { movingMass: 12.75, sources: OWN_DATA_SHEET },
    [ufactoryModelEnum.xArm6]: { torques: [163.2, 163.2, 81.6, 81.6, 30.6, 30.6], movingMass: 9.3516, sources: XARM },
    [ufactoryModelEnum.xArm7]: { torques: [163.2, 163.2, 81.6, 81.6, 81.6, 30.6, 30.6], movingMass: 10.4315, sources: XARM },
};

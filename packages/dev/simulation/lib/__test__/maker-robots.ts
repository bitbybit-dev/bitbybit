import * as Inputs from "../api/inputs";
import { SimulationService } from "../api/simulation-service";

type Mechanism = Inputs.Simulation.Mechanism;
export type MakerOptions = Omit<Inputs.Simulation.KukaDto, "model">;

const { robots } = new SimulationService();
const { universalRobotsModelEnum, frankaModelEnum, kukaModelEnum, abbModelEnum, ufactoryModelEnum } = Inputs.Simulation;

export const madeBy = <Model extends string>(models: Record<string, Model>, make: (inputs: MakerOptions & { model: Model }) => Mechanism): [string, (options: MakerOptions) => Mechanism][] =>
    Object.values(models).map(model => [model, options => make({ ...options, model })]);

const MAKERS = new Map([
    ...madeBy(universalRobotsModelEnum, inputs => robots.universalRobots(inputs)), ...madeBy(frankaModelEnum, inputs => robots.franka(inputs)),
    ...madeBy(kukaModelEnum, inputs => robots.kuka(inputs)), ...madeBy(abbModelEnum, inputs => robots.abb(inputs)), ...madeBy(ufactoryModelEnum, inputs => robots.ufactory(inputs)),
]);

export const MODELS = [...MAKERS.keys()];

export const makerRobot = (model: string, options: MakerOptions = {}): Mechanism => MAKERS.get(model)!(options);

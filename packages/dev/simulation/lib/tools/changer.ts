import type { Simulation } from "../api/inputs/simulation-inputs";
import { ENDS, frameAt, FRONT, UP } from "../robots/robot-frames";
import { box, disc, facingFront, fitting, middle, middleOf, mountOn, raised, ring, shapeOf, standingAt } from "./bodies";
import { seatOn } from "./holder";
import type { Body, ToolSizes } from "./tools-types";
import { ACCENT, ALUMINIUM, ANODISED, CHANGER, DARK_STEEL, FLANGE, STEEL } from "./tools.constants";

const ON_ROBOT = "changer";
const ON_TOOL = "changer plate";

const connection = (diameter: number, height: number, [from, to]: readonly [number, number]): Body[] => {
    const { block, plug } = CHANGER;
    const middleHeight = (from + to) / 2 * height;
    const plugs = plug.across.map(across => ({ ...facingFront(block.to * diameter), origin: [block.to * diameter, across * diameter, middleHeight] as [number, number, number] }));
    return [
        raised(DARK_STEEL, box([block.from * diameter, block.to * diameter], middleOf(block.width * diameter)), (to - from) * height, { cornerRadius: block.corner * diameter, rounding: block.corner * diameter / 2, frames: [standingAt(from * height)] }),
        disc(ACCENT, plug.radius * diameter, [0, plug.length * diameter], { segments: 24, frames: plugs }),
    ];
};

export const changer = ({ diameter, height, mass }: ToolSizes<"diameter" | "height">, fits: string): Simulation.Mechanism => {
    const { rim, waist, lip, nose, pin, rounding, onRobot } = CHANGER;
    const edges = { rounding: rounding * diameter };
    const pins = ENDS.map(end => frameAt([end * pin.across * diameter, 0, height], UP, FRONT));
    return {
        joints: [],
        links: [{
            name: ON_ROBOT, ...middle(mass, height),
            ...shapeOf([
                disc(ALUMINIUM, rim * diameter, [0, lip * height], edges),
                disc(ANODISED, waist * diameter, [lip * height, (1 - lip) * height], edges),
                disc(ALUMINIUM, rim * diameter, [(1 - lip) * height, height], edges),
                disc(STEEL, nose.radius * diameter, [height, height + nose.length * height], edges),
                disc(STEEL, pin.radius * diameter, [0, pin.length * height], { segments: 24, rounding: pin.radius * diameter / 2, frames: pins }),
                ...connection(diameter, height, onRobot),
            ]),
        }],
        connectors: [mountOn(ON_ROBOT), { name: FLANGE, link: ON_ROBOT, frame: standingAt(height), ...fitting(fits) }],
    };
};

export const isOnPlate = ({ links = [] }: Simulation.Mechanism): boolean => links.some(({ name }) => name === ON_TOOL);

export const changerPlate = ({ diameter, height, mass }: ToolSizes<"diameter" | "height">, fits: string): Simulation.Mechanism => {
    const { rim, neck, hole, rounding, onTool } = CHANGER;
    const edges = { rounding: rounding * diameter };
    const inner = hole * diameter;
    return {
        joints: [],
        links: [{
            name: ON_TOOL, ...middle(mass, height),
            ...shapeOf([
                ring(ALUMINIUM, [inner, rim * diameter], [0, neck.from * height], edges),
                ring(ANODISED, [inner, neck.radius * diameter], [neck.from * height, neck.to * height]),
                ring(ALUMINIUM, [inner, rim * diameter], [neck.to * height, height], edges),
                ...connection(diameter, height, onTool),
            ]),
        }],
        connectors: [{ ...mountOn(ON_TOOL), ...fitting(fits) }, seatOn(ON_TOOL, (neck.from + neck.to) / 2 * height, fits), { name: FLANGE, link: ON_TOOL, frame: standingAt(height) }],
    };
};

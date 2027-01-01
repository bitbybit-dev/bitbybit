import { InputError } from "@bitbybit-dev/base";
import { Simulation } from "../api/inputs/simulation-inputs";
import { valuesInLoops } from "../kinematics/chain";
import { linkFreedom, looseValues } from "../kinematics/freedom";
import { GROUND, TWIST_SIZE } from "../kinematics/kinematics.constants";
import type { CompiledMechanism, JointAxes, NamedAxes, OwnValue } from "../mechanisms/mechanism-types";
import type { HandlesAsked, PieceOfBody } from "./motion-types";

type Handle = Simulation.MechanismHandle;

const { mechanismHandlesEnum } = Simulation;

const JOINT_HANDLES: Partial<Record<OwnValue["kind"], Handle["kind"]>> = { angle: "turn", offset: "slide" };

const jointHandlesOf = ({ model, values: own }: CompiledMechanism, values: readonly number[]): Handle[] => {
    const isLoose = looseValues(model, values);
    return own.flatMap(({ joint, kind, isPassive }, at) => {
        const does = JOINT_HANDLES[kind];
        return does === undefined || isPassive || !isLoose[at]! ? [] : [{ kind: does, name: joint }];
    });
};

const isRigid = ({ values, model }: CompiledMechanism): ((joint: JointAxes) => boolean) => {
    const looped = valuesInLoops(model);
    const free = new Set(values.flatMap(({ joint, isPassive }, at) => (isPassive && !looped.has(at) ? [joint] : [])));
    return ({ type, name, closesLoop }) => !closesLoop && (type === "fastened" || free.has(name));
};

const piecesOf = (own: CompiledMechanism): PieceOfBody[] => {
    const carriers = new Map(own.joints.filter(isRigid(own)).map(({ child, link }) => [child, link]));
    return own.links.map((_, at) => {
        let [body, steps] = [at, 0];
        for (let carrier = carriers.get(body); carrier !== undefined && carrier !== GROUND; carrier = carriers.get(body)) {
            [body, steps] = [carrier, steps + 1];
        }
        return { body, steps };
    });
};

const outermostFirst = (own: CompiledMechanism, pieces: readonly PieceOfBody[]): NamedAxes[] =>
    [...own.connectors].sort((first, second) => pieces[second.link]!.steps - pieces[first.link]!.steps);

const connectorHandlesOf = (own: CompiledMechanism, { names, offset }: HandlesAsked, values: readonly number[]): Handle[] => {
    const pieces = piecesOf(own);
    const held = new Set<number>();
    const offered = names === undefined ? outermostFirst(own, pieces) : own.connectors.filter(({ name }) => names.includes(name));
    return offered.flatMap(({ name, link, axes }) => {
        const { body } = pieces[link]!;
        if (names === undefined && held.has(body)) {
            return [];
        }
        const { ways, directions } = linkFreedom(own.model, link, axes, values);
        if (directions === 0) {
            return [];
        }
        held.add(body);
        return [{ kind: ways === TWIST_SIZE ? "moveAndTurn" : "move", name, offset }];
    });
};

const checkNames = (names: readonly string[], known: ReadonlySet<string>): void => {
    const unknown = names.find(name => !known.has(name));
    if (unknown !== undefined) {
        const there = [...known].map(name => `\`${name}\``).join(", ");
        throw new InputError(`\`handleNames\` names \`${unknown}\`, which is no connector and no joint that can be moved by hand: there are ${there}.`, "handleNames");
    }
};

export const handlesOf = (own: CompiledMechanism, asked: HandlesAsked, values: readonly number[]): Handle[] => {
    const { which, names } = asked;
    const joints = jointHandlesOf(own, values);
    checkNames(names ?? [], new Set([...own.connectors, ...joints].map(({ name }) => name)));
    const hasConnectors = which === mechanismHandlesEnum.all || which === mechanismHandlesEnum.connectors;
    const hasJoints = which === mechanismHandlesEnum.all || which === mechanismHandlesEnum.joints;
    return [
        ...hasConnectors ? connectorHandlesOf(own, asked, values) : [],
        ...hasJoints ? joints.filter(({ name }) => names?.includes(name) !== false) : [],
    ];
};

import { InputError, isRecord } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { nameIn, refuseWrongMotion, startOf } from "../cells/cell-pose";
import type { CellMoment, CellPiece, CellPieces } from "../cells/cell-types";
import { cellPieces } from "../cells/pieces";
import { mechanismIssues } from "../mechanisms/check";
import { refuseIssues, say } from "../mechanisms/check-values";
import { compiledSound } from "../mechanisms/compile";
import type { Issues } from "../mechanisms/mechanism-types";
import { isUnit, unitsInMeter } from "../mechanisms/units";
import { motionIssues, valuesAt } from "../motion/motion-at";
import type { GivenScene } from "./physics-types";

type Motion = Simulation.MechanismMotion | Simulation.CellMotion;

const HELD_CLOSED: ReadonlySet<string> = new Set(["revolute", "ball", "fastened"]);

const CONTROL_CHARACTER = /\p{Cc}/u;

const isCell = (scene: unknown): boolean => isRecord(scene) && Array.isArray(scene["objects"]);

const isCellMotion = (motion: unknown): motion is Simulation.CellMotion => isRecord(motion) && Array.isArray(motion["moves"]);

const alone = (mechanism: Simulation.Mechanism): CellPieces => {
    refuseIssues(mechanismIssues(mechanism), "scene");
    const name = mechanism.model ?? "mechanism";
    return new Map([[name, { name, mechanism, own: compiledSound(mechanism), starts: undefined }]]);
};

const refuseLoops = (pieces: CellPieces): void => {
    for (const { mechanism: { joints } } of pieces.values()) {
        const strange = joints.find(({ closesLoop, type }) => closesLoop === true && !HELD_CLOSED.has(type ?? "revolute"));
        if (strange !== undefined) {
            throw new InputError(`\`scene\` has \`${strange.name}\`, a ${strange.type} joint that closes a loop, which physics cannot hold together yet; close the loop at a revolute, ball or fastened joint of it.`, "scene");
        }
    }
};

const namesWithin = ({ joints, links = [] }: Simulation.Mechanism, path: string): [string, string][] => [
    ...joints.flatMap(({ name, child }, at): [string, string][] => [[`${path}joints[${at}].name`, name], [`${path}joints[${at}].child`, child]]),
    ...links.map(({ name }, at): [string, string] => [`${path}links[${at}].name`, name]),
];

const refuseControlCharacters = (pieces: CellPieces, isAlone: boolean): void => {
    const issues: Issues = [];
    const names = [...pieces.values()].flatMap(({ name, mechanism }, at): [string, string][] => [
        [isAlone ? "model" : `objects[${at}].name`, name], ...namesWithin(mechanism, isAlone ? "" : `objects[${at}].mechanism.`),
    ]);
    names.filter(([, name]) => CONTROL_CHARACTER.test(name)).forEach(([path]) => { say(issues, path, "must not hold a line break or another control character"); });
    refuseIssues(issues, "scene");
};

export const givenScene = (scene: unknown): GivenScene => {
    const pieces = isCell(scene) ? cellPieces(scene, "scene") : alone(scene as Simulation.Mechanism);
    refuseControlCharacters(pieces, !isCell(scene));
    refuseLoops(pieces);
    const unit = [...pieces.values()].map(({ own }) => own.unit).find(isUnit);
    return { pieces, isAlone: !isCell(scene), ...(unit === undefined ? {} : { unit }), perMeter: unitsInMeter({ unit }) };
};

export const linkName = ({ isAlone }: Pick<GivenScene, "isAlone">, object: string, link: string): string => (isAlone ? link : nameIn(object, link));

export const linkNames = (given: GivenScene): string[] => [...given.pieces.values()].flatMap(({ name, own: { links } }) => links.map(link => linkName(given, name, link)));

const countOf = (pieces: CellPieces): number => [...pieces.values()].reduce((count, { own }) => count + own.values.length, 0);

export const momentOf = ({ pieces }: GivenScene, values: readonly number[] | undefined): CellMoment => {
    const start = startOf(pieces);
    if (values === undefined) {
        return start;
    }
    let next = 0;
    return { ...start, values: new Map([...pieces.values()].map(({ name, own }) => [name, values.slice(next, next += own.values.length)])) };
};

export const refuseValues = ({ pieces }: GivenScene, values: unknown): void => {
    const count = countOf(pieces);
    if (!Array.isArray(values) || values.length !== count || !values.every(value => Number.isFinite(value))) {
        throw new InputError(`\`values\` must be a list of ${count} finite numbers, one for each joint value, in the order a pose gives them.`, "values");
    }
};

export const refuseMotion = ({ pieces, isAlone }: GivenScene, motion: unknown): void => {
    if (isAlone) {
        const [{ own }] = [...pieces.values()] as [CellPiece];
        refuseIssues(motionIssues(motion as Simulation.MechanismMotion, own.values.length), "motion");
        return;
    }
    refuseWrongMotion(pieces, motion);
    if (isCellMotion(motion) && motion.handovers.length > 0) {
        throw new InputError("`motion` passes objects from hand to hand, which physics does not play yet; give a motion without handovers.", "motion");
    }
};

const movesOf = ({ pieces }: GivenScene, motion: Motion): readonly Simulation.CellMove[] => (isCellMotion(motion) ? motion.moves : [{ object: [...pieces.keys()][0]!, motion }]);

export const movedObjects = (scene: GivenScene, motion: Motion): string[] => movesOf(scene, motion).map(({ object }) => object);

export const secondsOf = (motion: Motion): number => (isCellMotion(motion) ? motion.seconds : motion.times.at(-1)!);

export const momentIn = (scene: GivenScene, start: CellMoment, motion: Motion | undefined, time: number): CellMoment => (motion === undefined ? start : {
    ...start, values: new Map([...start.values, ...movesOf(scene, motion).map(({ object, motion: own }): [string, readonly number[]] => [object, valuesAt(scene.pieces.get(object)!.own.values, own, time)])]),
});

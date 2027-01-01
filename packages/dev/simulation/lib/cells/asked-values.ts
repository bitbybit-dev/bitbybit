import { counted, isFiniteNumber } from "@bitbybit-dev/base";
import { say, within } from "../mechanisms/check-values";
import { beyondLimits } from "../mechanisms/compile";
import type { Issues, OwnValue } from "../mechanisms/mechanism-types";
import { LIMIT_SLACK } from "../mechanisms/mechanisms.constants";
import type { CellPiece, ValueSet } from "./cell-types";

const sayBeyond = (issues: Issues, value: number, { joint, least, most }: OwnValue, path: string): void => {
    say(issues, path, `is ${value}, and \`${joint}\` goes from ${least} to ${most}`);
};

const isBeyond = (value: number, { least, most }: OwnValue, slack: number): boolean => value < least - slack || value > most + slack;

export const checkJointValues = (issues: Issues, values: unknown, { name, own }: CellPiece, path: string): void => {
    if (!Array.isArray(values) || !values.every(isFiniteNumber)) {
        say(issues, path, "must be a list of finite numbers");
        return;
    }
    if (values.length !== own.values.length) {
        say(issues, path, `holds ${counted(values.length, "number")}; \`${name}\` has ${counted(own.values.length, "joint value")}: ${own.values.map(({ joint, kind }) => `${joint} ${kind}`).join(", ")}`);
        return;
    }
    const beyond = own.values.findIndex((value, at) => isBeyond(values[at]!, value, LIMIT_SLACK * own.model.paces[at]!));
    const [swung] = beyondLimits(own, values, LIMIT_SLACK);
    if (beyond !== -1) {
        sayBeyond(issues, values[beyond]!, own.values[beyond]!, `${path}[${beyond}]`);
    } else if (swung !== undefined) {
        say(issues, path, `swing \`${swung}\` further than it goes`);
    }
};

export const jointValueAsked = (issues: Issues, piece: CellPiece, joint: string, value: number, path: string): ValueSet | undefined => {
    const { values, model: { paces } } = piece.own;
    const at = values.findIndex(({ joint: name }) => name === joint);
    const found = values[at];
    if (found === undefined || values.filter(({ joint: name }) => name === joint).length > 1) {
        const known = [...new Set(values.map(({ joint: name }) => `\`${name}\``))].join(", ");
        say(issues, within(path, "joint"), found === undefined ? `names \`${joint}\`, which is no joint of \`${piece.name}\` with a value: it has ${known === "" ? "none" : known}` : `names \`${joint}\`, which has more than one value; only joints with one are set`);
        return undefined;
    }
    if (isBeyond(value, found, LIMIT_SLACK * paces[at]!)) {
        sayBeyond(issues, value, found, within(path, "value"));
        return undefined;
    }
    return { piece, at, value };
};

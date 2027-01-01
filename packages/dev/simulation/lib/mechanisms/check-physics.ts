import { isFiniteNumber, isRecord } from "@bitbybit-dev/base";
import type { Base } from "@bitbybit-dev/base";
import { base } from "../kinematics/geometry";
import { checkShape } from "./check-shapes";
import { checkAbove, checkFields, checkWithin, recordsOf, say, within } from "./check-values";
import type { Fields, Issues } from "./mechanism-types";
import { DRIVEN_TYPES, INERTIA_ENTRIES, INERTIA_SLACK, STRENGTHS } from "./mechanisms.constants";

const checkMotor = (issues: Issues, { motor, follows, passive }: Fields, path: string): void => {
    if (!isRecord(motor)) {
        say(issues, path, "must be an object with the `force` of the motor and how far it may `give` way");
        return;
    }
    checkFields(issues, motor, ["force", "give"], path, "a motor");
    if (follows !== undefined) {
        say(issues, path, "does not apply to a joint that follows another, whose motor moves both; give it to the joint that is followed");
    } else if (passive === true) {
        say(issues, path, "does not apply to a passive joint, which nothing drives");
    }
    for (const name of ["force", "give"].filter(given => motor[given] !== undefined)) {
        checkAbove(issues, motor[name], within(path, name));
    }
    if (motor["give"] !== undefined && motor["force"] === undefined) {
        say(issues, within(path, "give"), "needs the `force` at which it gives way that far");
    }
};

export const checkStrength = (issues: Issues, joint: Fields, path: string): void => {
    const { type, motor, closesLoop } = joint;
    const given = ["motor", ...STRENGTHS].filter(name => joint[name] !== undefined);
    if (closesLoop === true || !DRIVEN_TYPES.includes(type)) {
        given.forEach(name => { say(issues, within(path, name), closesLoop === true ? "does not apply to a joint that closes a loop, which nothing drives; give it to another joint of the loop" : `does not apply to a ${String(type)} joint, only to one that is revolute, slider or ball`); });
        return;
    }
    checkWithin(issues, joint, STRENGTHS, [0, Infinity], path);
    if (motor !== undefined) {
        checkMotor(issues, joint, within(path, "motor"));
    }
};

const isInertia = (value: unknown): value is Base.InertiaTensor => isRecord(value) && INERTIA_ENTRIES.every(entry => isFiniteNumber(value[entry]));

export const isInertiaOfABody = ({ xx, yy, zz, xy, xz, yz }: Base.InertiaTensor): boolean => {
    const largest = Math.max(Math.abs(xx), Math.abs(yy), Math.abs(zz), Math.abs(xy), Math.abs(xz), Math.abs(yz));
    if (largest === 0) {
        return true;
    }
    const half = (xx + yy + zz) / 2;
    const spread = [[half - xx, -xy, -xz], [-xy, half - yy, -yz], [-xz, -yz, half - zz]].map(row => base.vector.div({ vector: row, scalar: largest }));
    const sizes = base.math.singularValues({ rows: spread }).sizes;
    return Math.abs(sizes.reduce((sum, size) => sum + size, 0) - half / largest) <= INERTIA_SLACK;
};

const checkInertia = (issues: Issues, { inertia, mass }: Fields, path: string): void => {
    if (!isInertia(inertia)) {
        say(issues, path, `must hold ${INERTIA_ENTRIES.join(", ")}, a finite number each, as \`mesh.massProperties\` gives them`);
        return;
    }
    checkFields(issues, { ...inertia }, INERTIA_ENTRIES, path, "an inertia");
    if (mass === undefined) {
        say(issues, path, "needs the `mass` it belongs to");
    }
    if (!isInertiaOfABody(inertia)) {
        say(issues, path, "belongs to no real body: about no axis is a body harder to turn than about the two others together");
    }
};

export const checkBodyOf = (issues: Issues, link: Fields, path: string): void => {
    const { inertia, contact } = link;
    checkWithin(issues, link, ["friction"], [0, Infinity], path);
    if (inertia !== undefined) {
        checkInertia(issues, link, within(path, "inertia"));
    }
    if (contact !== undefined) {
        recordsOf(issues, contact, within(path, "contact"), "shapes").forEach((shape, at) => { checkShape(issues, shape, `${within(path, "contact")}[${at}]`); });
    }
};

import { englishList, isRecord } from "@bitbybit-dev/base";
import { connectorsOf, isAssemblySource } from "./component-sources";
import { DOCUMENT_KEYS } from "./document-keys";
import { checkFrame } from "./reference-checks";
import type { Known } from "./document-check-types";
import type { JointCheck, PlacedJoint } from "./joint-check-types";
import { checkWithinLimits, checkWithinSwing } from "./joint-limits";
import { JOINT_MOVES, JOINT_TAKES, JOINT_VALUES } from "./joint-values";
import type { JointType, JointValueName } from "./joint-values-types";
import type { DesignLibrary } from "./library";
import { jointsBetween } from "./loop-chains";
import { DesignProblem, pointer } from "./problems";
import { checkIdList, checkKeys, checkObject, checkText } from "./structure";
import { checkBoolean, checkNumber, oneOf } from "./value-checks";

const NEXT_TO: Readonly<Partial<Record<JointValueName, string>>> = { angle: "it turns by turnX, turnY and turnZ", turnX: "it turns by angle", turnY: "it turns by angle", turnZ: "it turns by angle" };

function checkTarget(to: unknown, moved: string, path: string, { known, library, byId }: JointCheck): void {
    if (isRecord(to) && "frame" in to) {
        checkKeys(to, ["frame"], path, false);
        checkFrame(to["frame"], pointer(path, "frame"), known);
        return;
    }
    const target = checkObject(to, ["component", "connector"], path, false, "a target { component, connector } or { frame }");
    const id = checkText(target["component"], pointer(path, "component"), "a component id");
    const other = byId.get(id);
    if (other === undefined || id === moved) {
        throw new DesignProblem(pointer(path, "component"), `"${id}" is not another component of this assembly`);
    }
    if (other["replicate"] !== undefined) {
        throw new DesignProblem(pointer(path, "component"), `"${id}" is replicated, so it has no one place to be joined to`);
    }
    if (other["pattern"] !== undefined) {
        throw new DesignProblem(pointer(path, "component"), `"${id}" is patterned, so it has no one place to be joined to`);
    }
    const targetConnector = checkText(target["connector"], pointer(path, "connector"), "a connector id");
    const theirs = connectorsOf(other, library);
    if (theirs !== undefined && !theirs.includes(targetConnector)) {
        throw new DesignProblem(pointer(path, "connector"), `"${targetConnector}" is not a connector of "${id}": its connectors are ${theirs.join(", ") || "none"}`);
    }
}

function checkRange(range: unknown, value: unknown, limitsPath: string, valuePath: string, known: Known): void {
    if (!Array.isArray(range) || range.length !== 2) {
        throw new DesignProblem(limitsPath, "limits are [least, most]");
    }
    range.forEach((bound: unknown, index) => checkNumber(bound, pointer(limitsPath, index), known));
    const [least, most] = range as unknown[];
    if (typeof least === "number" && typeof most === "number") {
        checkWithinLimits(typeof value === "number" ? value : undefined, least, most, limitsPath, valuePath);
    }
}

function checkLimits(joint: Record<string, unknown>, type: JointType, jointPath: string, known: Known): void {
    const path = pointer(jointPath, "limits");
    const limits = checkObject(joint["limits"], DOCUMENT_KEYS.jointLimits, path, false, "limits { angle?, offset?, x?, y?, swing? }");
    const allowed: readonly string[] = type === "ball" ? ["swing"] : JOINT_MOVES[type];
    for (const key of Object.keys(limits)) {
        const keyPath = pointer(path, key);
        if (!allowed.includes(key)) {
            const reason = type === "fastened" ? "a fastened joint moves nothing, so it has no limits" : type === "ball" ? "a ball joint is limited by its swing, the most it turns altogether" : `a ${type} joint lets only its ${englishList(allowed)} move`;
            throw new DesignProblem(keyPath, reason);
        }
        if (key === "swing") {
            checkNumber(limits[key], keyPath, known);
            if (typeof limits[key] === "number") {
                checkWithinSwing(undefined, limits[key], keyPath, jointPath);
            }
        } else {
            checkRange(limits[key], joint[key], keyPath, pointer(jointPath, key), known);
        }
    }
}

function checkValues(joint: Record<string, unknown>, type: JointType, path: string, known: Known): void {
    for (const key of JOINT_VALUES) {
        if (joint[key] === undefined) {
            continue;
        }
        if (!JOINT_TAKES[type].includes(key)) {
            const instead = type === "ball" || key.startsWith("turn") ? NEXT_TO[key] : undefined;
            throw new DesignProblem(pointer(path, key), `a ${type} joint takes no ${key}: ${instead !== undefined && type !== "fastened" ? instead : `it takes ${englishList(JOINT_TAKES[type])}`}`);
        }
        if (joint["closesLoop"] === true && JOINT_MOVES[type].includes(key)) {
            throw new DesignProblem(pointer(path, key), `the ${key} of a ${type} joint that closes a loop follows from the loop: give it to another joint of the loop`);
        }
        checkNumber(joint[key], pointer(path, key), known);
    }
}

function checkPlacedOnce(component: Record<string, unknown>, moved: string, path: string): void {
    if (component["replicate"] !== undefined) {
        throw new DesignProblem(path, `"${moved}" is placed on its set by replicate, so no joint can move it`);
    }
    if (component["pattern"] !== undefined) {
        throw new DesignProblem(path, `"${moved}" is patterned, so no joint can move it: place it at a frame, or join the assembly it sits in`);
    }
}

function checkMoved(joint: Record<string, unknown>, moved: string, path: string, { byId, movedBy }: JointCheck): Record<string, unknown> {
    const componentPath = pointer(path, "component");
    const component = byId.get(moved);
    if (component === undefined) {
        throw new DesignProblem(componentPath, `"${moved}" is not a component of this assembly`);
    }
    if (joint["closesLoop"] === true) {
        checkPlacedOnce(component, moved, componentPath);
        return component;
    }
    if (component["at"] !== undefined) {
        throw new DesignProblem(componentPath, `"${moved}" is placed at a frame, so no joint can move it`);
    }
    checkPlacedOnce(component, moved, componentPath);
    const earlier = movedBy.get(moved);
    if (earlier !== undefined) {
        throw new DesignProblem(componentPath, `"${moved}" is moved by the joint "${earlier}" already: a component is moved by one joint at most, and one more that holds it closes a loop: mark it with closesLoop`);
    }
    movedBy.set(moved, String(joint["id"]));
    return component;
}

function checkGivesWay(joint: Record<string, unknown>, type: JointType, path: string): void {
    for (const key of ["closesLoop", "passive"]) {
        if (joint[key] !== undefined) {
            checkBoolean(joint[key], pointer(path, key));
        }
    }
    if (joint["passive"] === true && joint["closesLoop"] === true) {
        throw new DesignProblem(pointer(path, "passive"), "a joint that closes a loop always follows from it: mark the others of the loop that give way");
    }
    if (joint["passive"] === true && type === "fastened") {
        throw new DesignProblem(pointer(path, "passive"), "a fastened joint moves nothing, so it cannot give way");
    }
    if (joint["limits"] !== undefined && joint["closesLoop"] === true) {
        throw new DesignProblem(pointer(path, "limits"), "a joint that closes a loop has no limits of its own: give them to another joint of the loop");
    }
}

function checkJoint(value: unknown, path: string, check: JointCheck): void {
    const { known, library } = check;
    const joint = checkObject(value, DOCUMENT_KEYS.joint, path, true, "a joint { id, type, component, connector, to }");
    oneOf(Object.keys(JOINT_MOVES), false)(joint["type"], pointer(path, "type"));
    const type = joint["type"] as JointType;
    checkGivesWay(joint, type, path);
    const moved = checkText(joint["component"], pointer(path, "component"), "a component id");
    const component = checkMoved(joint, moved, path, check);
    const connector = checkText(joint["connector"], pointer(path, "connector"), "a connector id");
    const own = connectorsOf(component, library);
    if (own !== undefined && !own.includes(connector)) {
        const placed = isAssemblySource(component, library) ? "assembly" : "part";
        throw new DesignProblem(pointer(path, "connector"), `"${connector}" is not a connector of the ${placed} "${moved}" places: its connectors are ${own.join(", ") || "none"}`);
    }
    checkTarget(joint["to"], moved, pointer(path, "to"), check);
    if (joint["flip"] !== undefined) {
        checkBoolean(joint["flip"], pointer(path, "flip"));
    }
    checkValues(joint, type, path, known);
    if (joint["limits"] !== undefined) {
        checkLimits(joint, type, path, known);
    }
}

function checkRings(moving: ReadonlyMap<string, PlacedJoint>): void {
    const done = new Set<string>();
    const inRings: string[] = [];
    for (const start of moving.keys()) {
        const path: string[] = [];
        const onPath = new Set<string>();
        let current: string | undefined = start;
        while (current !== undefined && !done.has(current) && !onPath.has(current)) {
            path.push(current);
            onPath.add(current);
            const target = targetComponent(moving.get(current)?.joint);
            current = target === current ? undefined : target;
        }
        if (current !== undefined && onPath.has(current)) {
            inRings.push(...path.slice(path.indexOf(current)));
        }
        path.forEach(id => done.add(id));
    }
    if (inRings.length > 0) {
        const first = inRings.reduce((best, id) => moving.get(id)!.index < moving.get(best)!.index ? id : best);
        throw new DesignProblem(pointer("/joints", moving.get(first)!.index, "to"), `"${first}" is moved, through its joints, by itself: join it to something that stands, and mark the joint that closes the loop with closesLoop`);
    }
}

function targetComponent(joint: Record<string, unknown> | undefined): string | undefined {
    const to = joint?.["to"];
    return isRecord(to) && typeof to["component"] === "string" ? to["component"] : undefined;
}

function checkLoop({ joint, index }: PlacedJoint, moving: ReadonlyMap<string, PlacedJoint>): void {
    const path = pointer("/joints", index);
    const [first, second] = [String(joint["component"]), targetComponent(joint)];
    const loop = [...jointsBetween(first, second, moving, placed => targetComponent(placed.joint))];
    if (loop.length === 0) {
        const sides = second === undefined ? `"${first}" is moved by no joint` : `neither "${first}" nor "${second}" is moved by a joint`;
        throw new DesignProblem(path, `${sides}, so there is no loop to close: leave closesLoop out`);
    }
    const able = loop.filter(each => each.joint["type"] !== "fastened");
    if (able.length === 0) {
        throw new DesignProblem(path, "every joint of this loop is fastened, so nothing in it moves and there is no loop to close");
    }
    if (!able.some(each => each.joint["passive"] === true)) {
        throw new DesignProblem(path, `no joint of this loop gives way: mark those that follow the others with passive, among ${englishList(able.map(each => `"${String(each.joint["id"])}"`))}`);
    }
}

export function checkJoints(joints: unknown, known: Known, library: DesignLibrary, byId: ReadonlyMap<string, Record<string, unknown>>, record: (check: () => void) => void): void {
    if (joints === undefined) {
        return;
    }
    if (!Array.isArray(joints)) {
        record(() => {
            throw new DesignProblem("/joints", "joints is a list");
        });
        return;
    }
    record(() => checkIdList(joints, "/joints", "joints"));
    const check: JointCheck = { known, library, byId, movedBy: new Map() };
    const sound = new Set<unknown>();
    joints.forEach((joint: unknown, index) => record(() => {
        checkJoint(joint, pointer("/joints", index), check);
        sound.add(joint);
    }));
    const given = joints.flatMap((joint: unknown, index): PlacedJoint[] => isRecord(joint) && typeof joint["component"] === "string" ? [{ joint, index }] : []);
    const moving = new Map<string, PlacedJoint>();
    given.filter(({ joint }) => joint["closesLoop"] !== true).forEach(placed => {
        const component = String(placed.joint["component"]);
        moving.set(component, moving.get(component) ?? placed);
    });
    record(() => checkRings(moving));
    given.filter(({ joint }) => joint["closesLoop"] === true && sound.has(joint)).forEach(placed => record(() => checkLoop(placed, moving)));
}

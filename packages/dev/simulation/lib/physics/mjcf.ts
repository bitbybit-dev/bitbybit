import type { Base } from "@bitbybit-dev/base";
import { base, gapOf, inRadians, lengthOf, placedPoint, summed, times } from "../kinematics/geometry";
import { GROUND } from "../kinematics/kinematics.constants";
import type { Axes } from "../kinematics/kinematics-types";
import { keptApart } from "./apart";
import { ballTurn, unturnedPlace } from "./controls";
import { JOINT_VALUES } from "../mechanisms/mechanisms.constants";
import { element, namesOnce, quaternionText } from "./mjcf-text";
import { standardOf } from "./motors";
import { isDetached, isMoving, middleOf, relativePlace } from "./physical-scene";
import type { ContactPiece, LinkBody, MjcfAttributes, Motor, PhysicsModel, PhysicsNames, SceneNode, StartedScene } from "./physics-types";
import { CLOSING_SPAN, HELD_HARD, INERTIA_LIFT, LEAST_INERTIA, LEAST_RADIUS, MOST_BY_NEWTON, NARROWEST, NO_LIMIT, PRESSED_HARD, RESTING_SECONDS, ROLL_SHARE, STEP, TWIST_SHARE, USUAL_FRICTION, WORLD } from "./physics.constants";

const SETTLING = 2.01;
const SETTLES: MjcfAttributes = { solref: [SETTLING * STEP, 1] };
const STIFF: MjcfAttributes = { ...SETTLES, solimp: HELD_HARD };
const LIMIT_STIFF: MjcfAttributes = { solreflimit: [SETTLING * STEP, 1], solimplimit: HELD_HARD };
const ENGINE: MjcfAttributes = { timestep: STEP, integrator: "Euler", cone: "elliptic", impratio: 10, noslip_iterations: 5 };
const HEAPED: MjcfAttributes = { solver: "CG", impratio: 1 };
const LINE_UP: Base.Vector3 = [0, 0, 1];

const { transforms } = base;

const frictionOf = (friction: number | undefined): MjcfAttributes => {
    const own = friction ?? USUAL_FRICTION;
    return { ...SETTLES, solimp: PRESSED_HARD, condim: 4, friction: [own, TWIST_SHARE * own, ROLL_SHARE * own], ...(friction === undefined ? {} : { priority: 1 }) };
};

const rangeOf = (least: number, most: number): [number, number] => {
    const spare = Math.max(0, NARROWEST - (most - least)) / 2;
    return [Math.max(least - spare, -NO_LIMIT), Math.min(most + spare, NO_LIMIT)];
};

const hullName = (at: number): string => `hull ${at + 1}`;

const namesFor = (nodes: readonly SceneNode[], motors: readonly Motor[]): PhysicsNames => {
    const wanted = nodes.map(({ joint }) => {
        const { name, type } = joint?.axes ?? { name: "", type: "fastened" };
        const kinds = JOINT_VALUES[type];
        return type === "ball" || type === "free" || kinds.length === 1 ? [name] : kinds.map(kind => `${name} ${kind}`);
    });
    const unique = namesOnce(wanted.flat());
    const firsts = wanted.map((_, at) => wanted.slice(0, at).flat().length);
    return {
        nodes: namesOnce(nodes.map(({ name, link }) => (link === GROUND ? `${name} base` : name)), [WORLD]),
        joints: wanted.map(({ length }, at) => unique.slice(firsts[at], firsts[at]! + length)),
        motors: namesOnce(motors.map(({ node, kind }) => {
            const { name, type } = nodes[node]!.joint!.axes;
            return JOINT_VALUES[type].length === 1 ? name : `${name} ${kind}`;
        })),
    };
};

class MjcfWriter {
    private readonly perMeter: number;
    private readonly nodes: readonly SceneNode[];
    private readonly names: PhysicsNames;
    private readonly middles: readonly Base.Point3[];
    private readonly children: readonly (readonly number[])[];
    private readonly assets: string[] = [];
    private readonly sites = new Map<number, string[]>();
    private readonly equalities: string[] = [];
    private readonly startPositions: number[] = [];

    constructor(private readonly started: StartedScene) {
        const { scene, motors } = started;
        this.perMeter = scene.perMeter;
        this.nodes = scene.nodes;
        this.names = namesFor(scene.nodes, motors);
        this.middles = scene.nodes.map(middleOf);
        this.children = scene.nodes.map((_, at) => scene.nodes.flatMap(({ parent }, other) => (parent === at ? [other] : [])));
        this.addLoops();
        this.addFollowers();
    }

    written(): PhysicsModel {
        const { scene, places, motors, controls, gravity, floor } = this.started;
        const roots = this.nodes.flatMap(({ parent }, at) => (parent === undefined ? [this.bodyOf(at)] : []));
        const apart = keptApart(scene, places, this.names.nodes, floor).map(([body1, body2]) => element("exclude", { body1, body2 }));
        const text = element("mujoco", { model: "bitbybit" }, [
            element("compiler", { angle: "radian", autolimits: "true", inertiafromgeom: "false" }),
            element("option", { ...ENGINE, ...(this.nodes.filter(({ joint }) => isDetached(joint)).length > MOST_BY_NEWTON ? HEAPED : {}), gravity, sleep_tolerance: RESTING_SECONDS * lengthOf(gravity) }, [element("flag", { sleep: "enable", multiccd: "enable", eulerdamp: "disable", autoreset: "disable" })]),
            element("asset", {}, this.assets),
            element("worldbody", {}, [this.floorText(), ...roots]),
            ...(apart.length === 0 ? [] : [element("contact", {}, apart)]),
            ...(this.equalities.length === 0 ? [] : [element("equality", {}, this.equalities)]),
            ...(motors.length === 0 ? [] : [element("actuator", {}, motors.map((motor, at) => this.motorText(motor, this.names.motors[at]!)))]),
            element("keyframe", {}, [element("key", { name: "start", qpos: this.startPositions, ctrl: controls.length === 0 ? undefined : controls })]),
        ]);
        return { text, names: this.names };
    }

    private meters(point: readonly number[]): number[] {
        return point.map(part => part / this.perMeter);
    }

    private pointIn(at: number, point: Base.Point3): number[] {
        return this.meters(gapOf(point, this.middles[at]!));
    }

    private standing(at: number): MjcfAttributes {
        const { scene, places } = this.started;
        const { joint, parent } = this.nodes[at]!;
        if (parent === undefined) {
            const { turn } = places[at]!;
            return { pos: this.meters(placedPoint(places[at]!, this.middles[at]!)), quat: quaternionText(turn) };
        }
        const { turn, move } = joint === undefined ? relativePlace(scene, places, at) : unturnedPlace(joint.step);
        return { pos: this.pointIn(parent, move), quat: quaternionText(turn) };
    }

    private startsLinkage(at: number): boolean {
        const isCarried = (node: number | undefined): boolean => node !== undefined && (isMoving(this.nodes[node]!.joint) || isCarried(this.nodes[node]!.parent));
        const isLinked = (node: number): boolean => this.children[node]!.some(child => isMoving(this.nodes[child]!.joint) || isLinked(child));
        const { joint, parent } = this.nodes[at]!;
        return isMoving(joint) && !isCarried(parent) && (!isDetached(joint) || isLinked(at));
    }

    private floorText(): string {
        const { floor } = this.started;
        return floor === undefined ? "" : element("geom", {
            name: "floor", type: "plane", size: [0, 0, 1], pos: this.meters(times(floor.up, floor.height)), quat: quaternionText(transforms.quaternionFromDirections({ from: LINE_UP, to: floor.up })), ...frictionOf(undefined),
        });
    }

    private bodyOf(at: number): string {
        const { body } = this.nodes[at]!;
        const joints = this.jointsOf(at);
        return element("body", { name: this.names.nodes[at]!, ...this.standing(at), ...(this.startsLinkage(at) ? { sleep: "never" } : {}) }, [
            ...joints, ...(body === undefined ? [] : [this.inertialOf(at, body), ...body.pieces.map(piece => this.pieceOf(at, piece, body))]), ...(this.sites.get(at) ?? []), ...this.children[at]!.map(child => this.bodyOf(child)),
        ]);
    }

    private inertialOf(at: number, { mass, center, inertia: { xx, yy, zz, xy, xz, yz } }: LinkBody): string {
        const perMeter2 = this.perMeter ** 2;
        const lift = INERTIA_LIFT * Math.max(xx, yy, zz) + mass * LEAST_RADIUS ** 2 * perMeter2 + LEAST_INERTIA * perMeter2;
        return element("inertial", { pos: this.pointIn(at, center), mass, fullinertia: [xx + lift, yy + lift, zz + lift, xy, xz, yz].map(entry => entry / perMeter2) });
    }

    private pieceOf(at: number, { form }: ContactPiece, { friction }: LinkBody): string {
        const own = frictionOf(friction);
        switch (form.kind) {
            case "ball": return element("geom", { type: "sphere", pos: this.pointIn(at, form.center), size: form.radius / this.perMeter, ...own });
            case "box": return element("geom", { type: "box", pos: this.pointIn(at, form.center), size: this.meters(form.sides.map(side => lengthOf(side) / 2)), xyaxes: [form.sides[0], form.sides[1]].flatMap(side => times(side, 1 / lengthOf(side))), ...own });
            case "hull": {
                const mesh = hullName(this.assets.length);
                this.assets.push(element("mesh", { name: mesh, vertex: form.corners.flatMap(corner => this.pointIn(at, corner)), inertia: "shell" }));
                return element("geom", { type: "mesh", mesh, ...own });
            }
            default: return element("geom", { type: form.kind, fromto: form.ends.flatMap(end => this.pointIn(at, end)), size: form.radius / this.perMeter, ...own });
        }
    }

    private jointsOf(at: number): string[] {
        const { piece, joint } = this.nodes[at]!;
        if (joint === undefined) {
            return [];
        }
        const { step, axes: { type, name, axes } } = joint;
        const names = this.names.joints[at]!;
        const now = this.started.treeValues.get(piece.name)!.slice(step.firstValue, step.firstValue + step.values.length);
        if (type === "free") {
            const place = this.started.places[at]!;
            this.startPositions.push(...this.meters(placedPoint(place, this.middles[at]!)), ...quaternionText(place.turn));
            return [element("freejoint", { name: names[0]! })];
        }
        const own = piece.mechanism.joints.find(({ name: given }) => given === name)!;
        const { damping = 0 } = own;
        const resisting: MjcfAttributes = { damping: own.damping, frictionloss: own.friction };
        if (type === "ball") {
            const swing = own.limits?.swing;
            this.startPositions.push(...quaternionText(ballTurn(step, now)));
            return [element("joint", { name: names[0]!, type: "ball", pos: this.meters(axes.origin), ...(swing === undefined ? {} : { range: [0, Math.max(inRadians(swing), NARROWEST)], ...LIMIT_STIFF }), ...resisting, armature: this.armatureAt(at, damping) })];
        }
        return step.values.map(({ part, axis, modelled }, along) => {
            const { source } = piece.own.model.follows[step.firstValue + along]!;
            const standard = standardOf(part === "slide" ? "offset" : "angle", this.perMeter);
            const { least, most, joint: owner } = piece.own.values[source]!;
            const isLimited = owner === name && (Number.isFinite(least) || Number.isFinite(most));
            this.startPositions.push(now[along]! * standard);
            return element("joint", {
                name: names[along]!, type: part === "slide" ? "slide" : "hinge", pos: this.meters(axes.origin), axis, ref: modelled * standard,
                ...(isLimited ? { range: rangeOf(least * standard, most * standard), ...LIMIT_STIFF } : {}), ...resisting, armature: this.armatureAt(at, damping, source),
            });
        });
    }

    private armatureAt(at: number, damping: number, source?: number): number | undefined {
        const own = this.started.motors.filter(({ node, value }) => node === at && (source === undefined || value === source)).map(({ armature }) => armature);
        return Math.max(0, ...own) + damping * STEP || undefined;
    }

    private motorText({ node, value, force, stiffness, damping }: Motor, name: string): string {
        const { piece, joint } = this.nodes[node]!;
        const { step, axes: { type } } = joint!;
        const along = step.values.findIndex((_, at) => piece.own.model.follows[step.firstValue + at]!.source === value);
        const isBall = type === "ball";
        return element("position", {
            name, joint: this.names.joints[node]![isBall ? 0 : along]!, ...(isBall ? { gear: [...step.values[along]!.axis, 0, 0, 0] } : {}), kp: stiffness, kv: damping, ...(force === undefined ? {} : { forcerange: [-force, force] }),
        });
    }

    private siteOn(node: number, axes: Axes, along: number, turn?: Base.Quaternion): string {
        const count = [...this.sites.values()].reduce((sum, sites) => sum + sites.length, 0);
        const name = `closing ${count + 1}`;
        this.sites.set(node, [...(this.sites.get(node) ?? []), element("site", { name, pos: this.pointIn(node, summed(axes.origin, times(axes.z, along))), ...(turn === undefined ? {} : { quat: quaternionText(turn) }) })]);
        return name;
    }

    private addLoops(): void {
        const { pieces, nodeOf, groundOf } = this.started.scene;
        pieces.forEach(({ name, own: { joints, model: { size } } }) => {
            const node = (link: number): number => (link === GROUND ? groundOf.get(name)! : nodeOf.get(name)![link]!);
            joints.filter(({ closesLoop }) => closesLoop).forEach(({ type, link, child, axes, childAxes }) => {
                if (type === "fastened") {
                    this.equalities.push(element("weld", { site1: this.siteOn(node(link), axes, 0, axes.turn), site2: this.siteOn(node(child), childAxes, 0, childAxes.turn), ...STIFF }));
                    return;
                }
                const span = CLOSING_SPAN * size;
                (type === "ball" ? [0] : [-span, span]).forEach(along => { this.equalities.push(element("connect", { site1: this.siteOn(node(link), axes, along), site2: this.siteOn(node(child), childAxes, along), ...STIFF })); });
            });
        });
    }

    private addFollowers(): void {
        this.nodes.forEach(({ piece, joint }, at) => {
            if (joint === undefined) {
                return;
            }
            const { step, axes: { name } } = joint;
            const given = piece.mechanism.joints.find(({ name: own }) => own === name)!;
            if (given.follows === undefined) {
                return;
            }
            const [{ source, ratio, shift }, leader] = [piece.own.model.follows[step.firstValue]!, piece.own.values[piece.own.model.follows[step.firstValue]!.source]!];
            const [own, its] = [standardOf(step.values[0]!.part === "slide" ? "offset" : "angle", this.perMeter), standardOf(leader.kind, this.perMeter)];
            const leading = this.nodes.findIndex(({ piece: { name: object }, joint: other }) => object === piece.name && other?.axes.name === piece.own.values[source]!.joint);
            this.equalities.push(element("joint", {
                joint1: this.names.joints[at]![0]!, joint2: this.names.joints[leading]![0]!, polycoef: [(shift + ratio * leader.modelled - step.values[0]!.modelled) * own, ratio * own / its, 0, 0, 0], ...STIFF,
            }));
        });
    }
}

export const physicsModel = (started: StartedScene): PhysicsModel => new MjcfWriter(started).written();

import type { Base, Clock } from "@bitbybit-dev/base";
import { Changes, InputError, LiveValue } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { SimulationMechanisms } from "../api/services/mechanisms";
import { base, summed, times, turnAbout, turnedBy } from "../kinematics/geometry";
import { linkFreedom } from "../kinematics/freedom";
import { hasMoved } from "../kinematics/reach";
import { refuseIssues } from "../mechanisms/check-values";
import { compiled } from "../mechanisms/compile";
import type { CompiledMechanism, Issues } from "../mechanisms/mechanism-types";
import { CLOSE_MARGIN, JOINT_VALUES, TOOL_POINTS } from "../mechanisms/mechanisms.constants";
import { withStopped } from "../mechanisms/posed";
import { freedomMessage, hurriedMessage, openLoopsMessage } from "../mechanisms/wording";
import { handlesOf } from "./handles";
import { hurriedJoints, withHurried } from "./hurry";
import { changesRead, liveNumber, pullsOf, valueAsked } from "./live-values";
import { valuesAt } from "./motion-at";
import type { FollowedMotion, LiveSettings, PlayedMotion, Pull, PulledFrame, Stand } from "./motion-types";
import { DIAL_SHARE, PULL_PASSES } from "./motion.constants";
import { WayBack } from "./way-back";

const { frame: frames, transforms } = base;

const isSameStand = (first: Stand, second: Stand): boolean =>
    first.reached === second.reached && first.message === second.message && first.pose.values.every((value, at) => value === second.pose.values[at])
    && first.pose.joints.every(({ stopped, tooFast }, at) => stopped === second.pose.joints[at]!.stopped && tooFast === second.pose.joints[at]!.tooFast);

export class MovedMechanism extends LiveValue<Simulation.MechanismPose> implements Simulation.LiveMechanism {
    readonly clock: Clock | undefined;
    private readonly own: CompiledMechanism;
    private readonly pulls: ReadonlyMap<string, Pull>;
    private readonly changes = new Changes();
    private readonly followed: FollowedMotion | undefined;
    private readonly start: Stand;
    private readonly ownHandles: readonly Simulation.MechanismHandle[];
    private readonly toolPoint: string | undefined;
    private stood: Stand;
    private before: number[] | undefined;
    private rest: Stand | undefined;
    private isPulled = false;
    private isOver = false;

    constructor(private readonly mechanisms: SimulationMechanisms, private readonly settings: LiveSettings, private readonly over: () => void) {
        super();
        const { mechanism, played, values, targets, handles } = settings;
        this.own = compiled(mechanism);
        this.pulls = pullsOf(this.own);
        this.toolPoint = TOOL_POINTS.find(point => this.own.connectors.some(({ name }) => name === point));
        this.clock = played?.clock;
        const start = values ?? (played === undefined ? undefined : this.playedValues(played));
        this.start = this.reachedFrom(targets, mechanisms.pose({ mechanism, ...(start === undefined ? {} : { values: start }) }).values);
        this.stood = this.start;
        this.ownHandles = handlesOf(this.own, handles, this.start.pose.values);
        this.followed = played === undefined ? undefined : this.following(played, values !== undefined || targets.length > 0);
    }

    override get value(): Simulation.MechanismPose {
        return this.pose;
    }

    get pose(): Simulation.MechanismPose {
        this.changes.read();
        return this.stood.pose;
    }

    get values(): number[] {
        return [...this.pose.values];
    }

    get reached(): boolean {
        this.changes.read();
        return this.stood.reached;
    }

    get pulled(): boolean {
        this.changes.read();
        return this.isPulled;
    }

    get held(): boolean {
        this.changes.read();
        return this.rest !== undefined;
    }

    get handles(): readonly Simulation.MechanismHandle[] {
        this.changes.read();
        return this.isOver ? [] : this.ownHandles;
    }

    get message(): string {
        this.changes.read();
        return this.stood.message;
    }

    standAt(values: number[]): void {
        this.followed?.wayBack.leave();
        this.goTo(this.standOf(values), true);
    }

    goBack(): void {
        const { followed } = this;
        this.goTo(followed === undefined ? this.start : this.standOf(followed.wayBack.arrive(this.playedValues(followed))), false);
    }

    describe(key: string): Simulation.LiveMechanismValue | undefined {
        const pull = this.pulls.get(key);
        if (pull === undefined) {
            return undefined;
        }
        if (pull.part !== "value") {
            const now = this.frameOf(pull.connector);
            return { value: pull.part === "position" ? now.origin : transforms.quaternionFromFrame({ frame: now }), name: pull.connector };
        }
        const { at, name } = pull;
        const now = this.pose.values[at]!;
        const isMoving = this.rest !== undefined || this.clock?.isPlaying === true;
        return liveNumber(this.own.values[at]!, name, { now, rest: this.rest?.pose.values[at] ?? now, size: this.own.model.size, isMoving });
    }

    preview(changes: Simulation.LiveChanges): void {
        this.pull(changes, PULL_PASSES);
        this.changes.tell();
    }

    commit(changes: Simulation.LiveChanges): void {
        this.pull(changes);
        this.followed?.wayBack.leave();
        this.rest = undefined;
        this.isPulled = true;
        this.changes.tell();
    }

    cancel(): void {
        if (this.rest !== undefined) {
            this.goTo(this.rest, this.isPulled);
        }
    }

    override subscribe(changed: () => void): () => void {
        return this.changes.subscribe(changed);
    }

    dialOf(joint: string, radius: number = this.pose.linkLength * DIAL_SHARE): Simulation.JointDial {
        const { type, frame: { normal, direction }, moved } = this.jointOf(joint, "angle", "turns about one axis");
        const zero = type === "planar" ? direction : turnedBy(turnAbout(normal, -this.modelledOf(joint, "angle")), direction);
        return { center: moved.origin, axis: normal, zero, radius };
    }

    railOf(joint: string): Simulation.JointRail {
        const { frame: { origin, normal } } = this.jointOf(joint, "offset", "slides along one axis");
        return { from: summed(origin, times(normal, -this.modelledOf(joint, "offset"))), direction: normal };
    }

    dispose(): void {
        if (this.isOver) {
            return;
        }
        this.isOver = true;
        this.followed?.leave();
        this.changes.tell();
        this.changes.clear();
        this.over();
    }

    private goTo(stand: Stand, isPulled: boolean): void {
        const isThere = this.rest === undefined && isPulled === this.isPulled && isSameStand(stand, this.stood);
        this.rest = undefined;
        this.isPulled = isPulled;
        this.stood = stand;
        this.before = undefined;
        if (!isThere) {
            this.changes.tell();
        }
    }

    private following(played: PlayedMotion, isAway: boolean): FollowedMotion {
        const wayBack = new WayBack(this.own.values, played.clock, isAway);
        return { ...played, wayBack, leave: played.clock.subscribe(milliseconds => { this.followMotion(played, wayBack, milliseconds); }) };
    }

    private standOf(values: number[]): Stand {
        const pose = this.mechanisms.pose({ mechanism: this.settings.mechanism, values });
        return { pose, reached: pose.closed, message: pose.closed ? "" : openLoopsMessage() };
    }

    private playedValues({ motion, clock }: PlayedMotion): number[] {
        return valuesAt(this.own.values, motion, clock.time);
    }

    private followMotion(played: PlayedMotion, wayBack: WayBack, milliseconds: number): void {
        const hasMoved = wayBack.notice(milliseconds);
        if (this.rest !== undefined) {
            if (!hasMoved) {
                return;
            }
            this.rest = undefined;
            wayBack.leave();
        }
        const aim = this.playedValues(played);
        const values = wayBack.valuesFor(aim, this.values, milliseconds);
        const held = this.settings.targets.filter(({ must }) => must);
        this.isPulled &&= values !== aim;
        this.before = undefined;
        this.stood = this.standOf(values);
        if (values !== aim && held.length > 0) {
            const { pose, reached, message } = this.reachedFrom(held, this.stood.pose.values, PULL_PASSES);
            this.stood = { pose, reached, message: reached ? "" : message };
        }
        if (values === aim) {
            const hurried = hurriedJoints(this.own.values, played.motion, played.clock.time);
            this.stood = this.withNote({ ...this.stood, pose: withHurried(this.stood.pose, hurried) }, hurriedMessage(hurried));
        }
        this.stood = this.withNote(this.stood, this.closeMessage(this.toolPoint));
        this.changes.tell();
    }

    private pull(changes: Simulation.LiveChanges, passes?: number): void {
        const issues: Issues = [];
        const { values, frames: pulled } = changesRead(issues, this.pulls, changes);
        refuseIssues(issues, "changes");
        const { pose: rest } = this.rest ??= this.stood;
        if (!this.isOver) {
            this.clock?.pause();
        }
        const turned = new Map([...values].map(([at, value]) => [at, valueAsked(this.own.values[at]!, value, this.pose.values[at]!)]));
        const targets = [
            ...this.settings.targets,
            ...[...turned].map(([at, value]) => this.valueTarget(at, value)),
            ...[...pulled].map(([connector, asked]) => this.frameTarget(connector, asked, rest)),
        ];
        const standing = this.pose.values;
        const goesOn = pulled.size > 0 || this.own.model.driven.length === 0;
        this.stood = goesOn ? this.reachedFrom(targets, standing, passes, this.before) : this.reachedFrom(targets, this.withOthersHeld(turned, standing), passes);
        this.before = hasMoved(this.own.model, standing, this.stood.pose.values) ? standing : this.before;
        const [connector = this.toolPoint] = pulled.keys();
        this.stood = this.withNote(this.stood, this.closeMessage(connector));
    }

    private withNote(stand: Stand, note: string): Stand {
        return note === "" ? stand : { ...stand, message: stand.message === "" ? note : `${stand.message} ${note}` };
    }

    private closeMessage(connector: string | undefined): string {
        const found = this.own.connectors.find(({ name }) => name === connector);
        if (found === undefined) {
            return "";
        }
        const { ways, share, slowest } = linkFreedom(this.own.model, found.link, found.axes, this.stood.pose.values);
        return ways > 0 && share <= CLOSE_MARGIN ? freedomMessage(ways, share, slowest) : "";
    }

    private withOthersHeld(turned: ReadonlyMap<number, number>, standing: number[]): number[] {
        return this.reachedFrom(this.own.model.driven.map(at => this.valueTarget(at, turned.get(at) ?? standing[at]!)), standing, undefined, this.before).pose.values;
    }

    private valueTarget(at: number, value: number): Simulation.MechanismTarget {
        const { joint, kind } = this.own.values[at]!;
        return this.mechanisms.valueTarget({ joint, kind: kind as Simulation.jointValueEnum, value });
    }

    private frameTarget(connector: string, { position, turn }: PulledFrame, rest: Simulation.MechanismPose): Simulation.MechanismTarget {
        const origin = position ?? this.frameOf(connector, rest).origin;
        return turn === undefined
            ? this.mechanisms.pointTarget({ connector, point: origin })
            : this.mechanisms.frameTarget({ connector, frame: frames.fromQuaternion({ origin, quaternion: turn }) });
    }

    private reachedFrom(targets: Simulation.MechanismTarget[], from: number[], passes?: number, before?: number[]): Stand {
        const { mechanism, support, up } = this.settings;
        const { values, reached, stopped, message } = this.mechanisms.reach({
            mechanism, targets, values: from, up,
            ...(support === undefined ? {} : { support }), ...(passes === undefined ? {} : { passes }), ...(before === undefined ? {} : { before }),
        });
        const pose = this.mechanisms.pose({ mechanism, values });
        return { pose: reached ? pose : withStopped(pose, stopped), reached, message };
    }

    private frameOf(connector: string, { connectors }: Simulation.MechanismPose = this.pose): Base.Frame {
        return connectors.find(({ name }) => name === connector)!.frame;
    }

    private modelledOf(joint: string, kind: "angle" | "offset"): number {
        return this.settings.mechanism.joints.find(({ name }) => name === joint)![kind] ?? 0;
    }

    private jointOf(joint: string, kind: "angle" | "offset", does: string): Simulation.JointPose {
        const found = this.pose.joints.find(({ name }) => name === joint);
        if (found === undefined || !JOINT_VALUES[found.type].some(own => own === kind)) {
            const known = this.pose.joints.filter(({ type }) => JOINT_VALUES[type].some(own => own === kind)).map(({ name }) => `\`${name}\``);
            throw new InputError(`\`joint\` names \`${joint}\`, which is no joint that ${does}: ${known.length === 0 ? "there is none" : `there ${known.length === 1 ? "is" : "are"} ${known.join(", ")}`}.`, "joint");
        }
        return found;
    }
}

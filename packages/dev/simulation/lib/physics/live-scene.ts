import type { Clock } from "@bitbybit-dev/base";
import { Changes, LiveValue, messageOf } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { EngineSource } from "./engine-source";
import { estimatedLinks, lostLinks, motorLoads } from "./motor-loads";
import { PhysicsPlay } from "./physics-play";
import type { BuiltScene, EngineModule, LiveSetup, SaidLast, ScenePoseShown, ShownAt, TouchingShapes } from "./physics-types";
import { FRAME_BUDGET, JUMP_BUDGET } from "./physics.constants";
import { ownPush, refusePush, refuseUnknownLink } from "./pushes";
import { builtScene, shapesIn } from "./setup";
import type { KnownShapes } from "./shape-facts";
import { posedScene, touchingShapes, withTouching } from "./shown-pose";
import { insideMessage, liveMessage, lostMessage, WAITING } from "./wording";

const setBackInAFrame = new WeakSet<Clock>();

export class LiveScene extends LiveValue<ScenePoseShown> implements Simulation.LivePhysics {
    readonly clock: Clock;
    private readonly changes = new Changes();
    private readonly leaveClock: () => void;
    private readonly startValues: readonly number[];
    private readonly early: Simulation.PhysicsPush[] = [];
    private built: BuiltScene | undefined;
    private play: PhysicsPlay | undefined;
    private touching: TouchingShapes | undefined;
    private shown: ShownAt | undefined;
    private failure: string | undefined;
    private always: readonly string[] = [];
    private isSlow = false;
    private isWaitingFor = false;
    private followed = 0;
    private said: SaidLast | undefined;
    private isOver = false;

    constructor(private readonly setup: LiveSetup, private readonly source: EngineSource, private readonly shapes: KnownShapes, private readonly over: () => void) {
        super();
        this.clock = setup.clock;
        this.startValues = [...setup.start.values.values()].flat();
        this.leaveClock = this.clock.subscribe(milliseconds => { this.followClock(milliseconds); });
        void this.start();
    }

    override get value(): ScenePoseShown {
        this.changes.read();
        const { time } = this.clock;
        if (this.shown === undefined || (this.shown.time !== time && !this.isOver)) {
            const values = this.valuesNow(time, JUMP_BUDGET);
            const pose = posedScene(this.setup.given, this.setup.start, values);
            this.shown = { time, pose: this.touching === undefined ? pose : withTouching(pose, this.touching) };
        }
        return this.shown.pose;
    }

    get pose(): ScenePoseShown {
        return this.value;
    }

    get values(): number[] {
        return [...this.value.values];
    }

    get started(): boolean {
        this.changes.read();
        return this.play !== undefined;
    }

    get loads(): Simulation.MotorLoad[] {
        this.changes.read();
        if (this.said !== undefined) {
            return [...this.said.loads];
        }
        if (this.play === undefined || this.built === undefined) {
            return [];
        }
        const time = Math.min(this.clock.time, this.play.time);
        const { started: { scene, motors } } = this.built;
        return motorLoads(scene, motors, this.play.forcesAt(time).map(force => ({ force, time })));
    }

    get estimated(): string[] {
        return this.built === undefined ? [] : estimatedLinks(this.built.started.scene);
    }

    get message(): string {
        this.changes.read();
        if (this.said !== undefined) {
            return this.said.message;
        }
        if (this.failure !== undefined || this.play === undefined) {
            return this.failure ?? WAITING;
        }
        return liveMessage(this.loads, this.play.broke, this.isSlow, this.always);
    }

    push(push: Simulation.PhysicsPush): void {
        if (this.isOver) {
            return;
        }
        refusePush(push);
        refuseUnknownLink(this.setup.given, push);
        if (this.play === undefined) {
            this.early.push(ownPush(push));
            return;
        }
        this.play.push(ownPush(push), this.clock.time);
        this.refresh();
    }

    restart(): void {
        if (this.isOver) {
            return;
        }
        this.early.splice(0);
        this.play?.restart();
        this.isSlow = false;
        const hasFailed = this.failure !== undefined;
        this.failure = undefined;
        this.clock.seek(0);
        this.refresh();
        if (hasFailed) {
            void this.start();
        }
    }

    dispose(): void {
        if (this.isOver) {
            return;
        }
        this.leaveClock();
        void this.value;
        this.said = { loads: this.loads, message: this.message };
        this.isOver = true;
        this.play?.dispose();
        this.changes.clear();
        this.over();
    }

    override subscribe(changed: () => void): () => void {
        return this.changes.subscribe(changed);
    }

    private async start(): Promise<void> {
        try {
            const [engine] = await Promise.all([this.source.arrived(), this.shapes.arrived(shapesIn(this.setup.given))]);
            if (this.isOver) {
                return;
            }
            this.begin(engine);
        } catch (thrown) {
            if (this.isOver) {
                return;
            }
            this.play?.dispose();
            this.play = undefined;
            this.failure = messageOf(thrown);
        }
        this.refresh();
    }

    private begin(engine: EngineModule): void {
        const built = builtScene(this.setup, this.shapes);
        const touching = this.setup.showContact ? touchingShapes(built.started.scene) : undefined;
        const play = new PhysicsPlay(engine, built, this.setup);
        this.built = built;
        this.play = play;
        this.always = [insideMessage(play.inside), lostMessage(lostLinks(built.started.scene))];
        this.touching = touching;
        this.early.splice(0).forEach(push => { play.push(push, 0); });
    }

    private refresh(): void {
        this.shown = undefined;
        this.changes.tell();
    }

    private valuesNow(time: number, budget: number): readonly number[] {
        if (this.play === undefined) {
            return this.startValues;
        }
        this.play.reach(time, budget);
        return this.play.rowAt(Math.min(time, this.play.time));
    }

    private followClock(milliseconds: number): void {
        if (this.isWaitingFor) {
            return;
        }
        const isInAFrame = milliseconds !== 0 || setBackInAFrame.has(this.clock);
        const asked = this.timeAsked(milliseconds);
        const reached = this.play === undefined ? (this.failure === undefined ? 0 : asked) : this.reachedAt(asked, isInAFrame ? FRAME_BUDGET : JUMP_BUDGET);
        if (reached < asked) {
            this.isWaitingFor = true;
            this.setBack(reached, isInAFrame);
            this.isWaitingFor = false;
        }
        this.followed = this.clock.time;
        this.refresh();
    }

    private timeAsked(milliseconds: number): number {
        const { time, seconds, loops, speed } = this.clock;
        const hasStartedOver = milliseconds !== 0 && loops && speed > 0 && time < this.followed;
        return hasStartedOver ? seconds ?? time : time;
    }

    private setBack(time: number, isInAFrame: boolean): void {
        const { clock } = this;
        if (!isInAFrame || setBackInAFrame.has(clock)) {
            clock.seek(time);
            return;
        }
        const hasEnded = !clock.isPlaying && clock.time === clock.seconds;
        setBackInAFrame.add(clock);
        clock.seek(time);
        if (hasEnded) {
            clock.play();
        }
        setBackInAFrame.delete(clock);
    }

    private reachedAt(time: number, budget: number): number {
        const play = this.play!;
        const isThere = play.reach(time, budget);
        this.isSlow = !isThere && play.broke === undefined;
        return isThere ? time : Math.min(time, play.time);
    }
}

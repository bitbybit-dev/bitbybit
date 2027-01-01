import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { messageOf } from "@bitbybit-dev/base";
import { NO_SHAPE_BEFORE } from "./constants";
import { sha256 } from "./digest";
import { sameBody, sameMasses } from "./measured-shape";
import { cleanedUp, nothing, unlessTrapped } from "./problems";
import type { BodyStart, Comparing, HistoryStep, HistoryStop, RebuildAsk, RebuildContext, Rebuilt } from "./rebuild-types";
import { bodyOf, RebuiltFeatures, toolsOf } from "./rebuilt-features";

const NO_FEATURES = "it came without features";
const DIFFERS = "its features make another shape than the file holds";
const NO_BODY = "its features make no body";
const NO_TOOL = "a body it uses up was not given or could not be read";
const CERTAIN: ReadonlySet<string> = new Set([NO_SHAPE_BEFORE, NO_TOOL]);
const LOST_COLOURS = "the colours of single faces cannot be kept on the rebuilt body";

function hasFeatures(step: HistoryStep): boolean {
    return step.features !== undefined && step.features.length > 0;
}

function toolsUsedBy({ features = [] }: HistoryStep): string[] {
    return features.flatMap(toolsOf);
}

function stepsRead(history: RebuildAsk["history"]): Set<number> {
    const { steps, body } = history;
    const wanted = new Set([body]);
    return new Set(steps.map((step, index) => ({ step, index })).reverse().filter(({ step }) => {
        const changed = bodyOf(step, history);
        const isRead = wanted.has(changed);
        if (isRead && hasFeatures(step)) {
            toolsUsedBy(step).forEach(tool => wanted.add(tool));
        } else {
            wanted.delete(changed);
        }
        return isRead;
    }).map(({ index }) => index));
}

function startFrom(body: string, step: number, shape: TopoDS_Shape, context: RebuildContext): BodyStart {
    const data = context.occt.io.saveShapeBrepBinary({ shape, withTriangulation: false });
    const id = `start${step}`;
    return { body, owner: body, step, shape, data, asset: { id, uri: `${id}.brep`, sha256: sha256(data), mediaType: "model/vnd.occt.brep" } };
}

class Rebuild {
    private readonly used = new Set<string>();
    private readonly read: ReadonlySet<number>;
    private made: RebuiltFeatures;
    private stops: HistoryStop[] = [];

    constructor(private readonly ask: RebuildAsk, private readonly context: RebuildContext) {
        this.read = stepsRead(ask.history);
        this.made = new RebuiltFeatures(ask, this.used, context);
    }

    run(): Rebuilt {
        return cleanedUp(() => this.through("last") ?? this.through("masses") ?? this.through("whole")!, () => {
            this.made.release();
            this.context.cache.trim(this.used);
        });
    }

    private through(comparing: Comparing): Rebuilt | undefined {
        const { steps } = this.ask.history;
        this.made.release();
        this.made = new RebuiltFeatures(this.ask, this.used, this.context);
        this.stops = [];
        for (const [index, step] of steps.entries()) {
            if (hasFeatures(step) && !this.read.has(index)) {
                continue;
            }
            const reason = this.reasonAgainst(step, index, comparing);
            if (reason === undefined) {
                continue;
            }
            if (hasFeatures(step) && comparing !== "whole" && !this.isCertain(reason, step, index)) {
                return undefined;
            }
            if (index === this.last) {
                return this.shapeAlone(reason);
            }
            this.stops.push(this.stopAt(index, reason));
            if (this.read.has(index)) {
                this.startAfter(index, bodyOf(step, this.ask.history));
            }
        }
        return this.finished();
    }

    private get last(): number {
        return this.ask.history.steps.length - 1;
    }

    private finished(): Rebuilt {
        this.made = this.made.only(this.ask.history.body);
        if (this.made.broken !== undefined) {
            return this.shapeAlone(this.made.broken.reason);
        }
        const coloured = unlessTrapped(this.context.occ, () => this.made.coloured(this.ask.coloured, this.ask.stored.after(this.last)!), nothing);
        if (coloured === undefined) {
            return this.shapeAlone(LOST_COLOURS);
        }
        const { steps: kept, ...rebuilt } = this.made.result;
        return { stops: this.stopsInOrder(), kept, made: { ...rebuilt, coloured } };
    }

    private shapeAlone(reason: string): Rebuilt {
        this.stops.push(this.stopAt(this.last, reason));
        return { stops: this.stopsInOrder(), kept: 0 };
    }

    private stopsInOrder(): HistoryStop[] {
        return [...this.stops].sort((a, b) => a.step - b.step);
    }

    private startAfter(index: number, body: string): void {
        const shape = this.ask.stored.after(index)?.shape;
        this.goOnWith(this.made.startedAgain(body, shape === undefined ? undefined : startFrom(body, index, shape, this.context)));
    }

    private goOnWith(made: RebuiltFeatures): void {
        this.made = made;
        const { broken } = made;
        if (broken?.step !== undefined) {
            this.stops.push(this.stopAt(broken.step, broken.reason));
            this.startAfter(broken.step, broken.body);
        } else if (broken !== undefined) {
            this.goOnWith(made.startedAgain(broken.body, undefined));
        }
    }

    private reasonAgainst(step: HistoryStep, index: number, comparing: Comparing): string | undefined {
        if (!hasFeatures(step)) {
            return step.reason ?? NO_FEATURES;
        }
        const body = bodyOf(step, this.ask.history);
        if (step.features!.some(({ id }) => id === body) && (this.made.lacks(body) || this.made.isStoredShapeAlone(body))) {
            this.goOnWith(this.made.without(body));
        }
        const reason = this.problemWith(step, index, comparing);
        if (reason !== undefined) {
            this.goOnWith(this.made.withoutStep());
            if (reason === DIFFERS || !this.isStill(body, index)) {
                return reason;
            }
        }
        this.made.keepStep(step, index);
        return undefined;
    }

    private isCertain(reason: string, step: HistoryStep, index: number): boolean {
        return CERTAIN.has(reason) || unlessTrapped(this.context.occ, () => [bodyOf(step, this.ask.history), ...toolsUsedBy(step)].every(body => this.made.isRight(body, index)), () => false);
    }

    private stopAt(step: number, reason: string): HistoryStop {
        const { name } = this.ask.history.steps[step]!;
        return { step, ...name === undefined ? {} : { name }, reason };
    }

    private isStill(body: string, index: number): boolean {
        return !this.made.lacks(body) && !this.made.isStoredShapeAlone(body) && unlessTrapped(this.context.occ, () => {
            const [made, stored] = [this.made.measuredBody(body), this.ask.stored.after(index)];
            return made !== undefined && stored !== undefined && sameBody(made, stored);
        }, () => false);
    }

    private problemWith(step: HistoryStep, index: number, comparing: Comparing): string | undefined {
        const { made } = this;
        made.turnTo(step, index);
        if (made.lacks(bodyOf(step, this.ask.history))) {
            return NO_SHAPE_BEFORE;
        }
        if (toolsUsedBy(step).some(tool => made.lacks(tool))) {
            return NO_TOOL;
        }
        const isLast = index === this.last;
        return unlessTrapped<string | undefined>(this.context.occ, () => {
            const problem = made.problemOf(step);
            const stored = problem === undefined && (isLast || comparing !== "last") ? this.ask.stored.after(index) : undefined;
            if (stored === undefined) {
                return problem;
            }
            const isSame = isLast || comparing === "whole" ? sameBody : sameMasses;
            return made.body === undefined ? NO_BODY : isSame(made.body, stored) ? undefined : DIFFERS;
        }, messageOf);
    }
}

export function rebuiltBody(ask: RebuildAsk, context: RebuildContext): Rebuilt {
    return new Rebuild(ask, context).run();
}

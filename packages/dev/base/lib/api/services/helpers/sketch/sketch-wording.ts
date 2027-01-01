import type * as Inputs from "../../../inputs";
import type { LostShape, SketchConflict, UnevenArc } from "./sketch-types";
import { englishList } from "../../../kernel-calls/failure-message";
import { counted, plural } from "../../../kernel-calls/wording";
import { roundedToDigits } from "../geometry/scalars";
import { ANGULAR, MOST_LETTERS, MOST_NAMED, SHOWN_DIGITS } from "./sketch.constants";

type Drawn = Inputs.Constraints.ConstrainedSketch;

export const quoted = (name: string): string => `\`${name.length > MOST_LETTERS ? `${name.slice(0, MOST_LETTERS)}...` : name}\``;

export const listed = (names: readonly string[]): string =>
    englishList(names.length > MOST_NAMED ? [...names.slice(0, MOST_NAMED), `${names.length - MOST_NAMED} more`] : names);

const said = (constraint: Inputs.Constraints.SketchConstraint): string => {
    const size = "value" in constraint && constraint.value !== undefined ? ` ${roundedToDigits(constraint.value, SHOWN_DIGITS)}` : "";
    const about = constraint.type === "symmetric" ? ` about ${quoted(constraint.about)}` : "";
    return `\`${constraint.type}\`${size} of ${englishList(constraint.of.map(quoted))}${about}`;
};

class SketchWording {
    private readonly byName: ReadonlyMap<string, Inputs.Constraints.SketchConstraint>;
    private readonly timesSaid = new Map<string, number>();

    private readonly rounds: ReadonlySet<string>;

    constructor({ circles = [], arcs = [], constraints = [] }: Drawn) {
        this.rounds = new Set([...circles, ...arcs].map(({ id }) => id));
        this.byName = new Map(constraints.map((constraint, at) => [constraint.id ?? `constraints[${at}]`, constraint]));
        for (const text of constraints.filter(({ id }) => id === undefined).map(said)) {
            this.timesSaid.set(text, (this.timesSaid.get(text) ?? 0) + 1);
        }
    }

    conflict({ constraints, lost }: SketchConflict): string {
        const without = lost.length === 0 ? "" : ` without ${this.losses(lost)}`;
        return constraints.length === 1 ? `No way was found for ${this.named(constraints[0]!)} to hold${without}.` : `No way was found for these to hold together${without}: ${this.all(constraints)}.`;
    }

    miss(worst: Inputs.Constraints.MissedConstraint | UnevenArc): string {
        if ("part" in worst) {
            return `One end of ${quoted(worst.part)} is ${roundedToDigits(worst.by, SHOWN_DIGITS)} farther from its center than the other.`;
        }
        const { constraint, by } = worst;
        return `${this.named(constraint)} is off by ${roundedToDigits(by, SHOWN_DIGITS)}${this.isAngular(this.byName.get(constraint)!) ? " degrees" : ""}.`;
    }

    repeat({ constraint, by }: Inputs.Constraints.RepeatedConstraint): string {
        return by.length === 0 ? `${this.named(constraint)} changes nothing.` : `${this.named(constraint)} only repeats what ${this.all(by)} already ${plural(by.length, "says", "say")}.`;
    }

    private isAngular({ type, of }: Inputs.Constraints.SketchConstraint): boolean {
        return ANGULAR.includes(type) && !of.some(part => this.rounds.has(part) && type !== "angle");
    }

    private losses(lost: readonly LostShape[]): string {
        return listed(lost.map(({ part, size, other }) => (other === undefined ? `${quoted(part)} losing its ${size}` : `${quoted(part)} and ${quoted(other)} falling on one place`)));
    }

    private named(name: string): string {
        const constraint = this.byName.get(name)!;
        if (constraint.id !== undefined) {
            return quoted(name);
        }
        const text = said(constraint);
        return this.timesSaid.get(text) === 1 ? text : `${text} (${quoted(name)})`;
    }

    private all(names: readonly string[]): string {
        return listed(names.map(name => this.named(name)));
    }
}

const fewOf = (sentences: readonly string[], noun: string): string[] =>
    (sentences.length > MOST_NAMED ? [...sentences.slice(0, MOST_NAMED), `And ${counted(sentences.length - MOST_NAMED, noun)} more.`] : [...sentences]);

export const solutionMessage = (drawn: Drawn, { solved, free, repeated }: Omit<Inputs.Constraints.SketchSolution, "message">, conflicts: readonly SketchConflict[], worst: Inputs.Constraints.MissedConstraint | UnevenArc | undefined): string => {
    const wording = new SketchWording(drawn);
    return [
        ...solved ? [free === 0 ? "Every constraint holds and nothing is left to move." : `Every constraint holds; ${counted(free, "way")} to move ${plural(free, "is", "are")} left.`] : [],
        ...!solved && conflicts.length === 0 ? ["No way was found for every constraint to hold."] : [],
        ...fewOf(conflicts.map(conflict => wording.conflict(conflict)), "conflict"),
        ...worst === undefined ? [] : [wording.miss(worst)],
        ...fewOf(repeated.map(one => wording.repeat(one)), "repeated constraint"),
    ].join(" ");
};

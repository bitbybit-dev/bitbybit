import { degreesOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { distance2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type { Piece } from "../../sketch/outline";
import type { Command, Constraint, Sketch } from "./drawn-pens";
import { piecesOf, sketchOf } from "./drawn-pens";

export interface RoughSketch {
    readonly sketch: Sketch;
    readonly wanted: readonly Piece[];
}

const TYPES = ["line", "hLine", "vLine", "polarLine", "tangentLine", "threePointArc", "tangentArc", "sagittaArc", "bulgeArc", "quadratic", "cubic"] as const;
const TEXTS = new Set(["type", "id", "relative"]);

const HELD_SHARE = 0.3;
const RELATIVE_SHARE = 0.4;
const CORNER_SHARE = 0.15;
const MORE_SEED = 104729;
const CLEAR_OF_THE_AXIS = 0.1;
const CORNER: Command = { type: "filletCorner", radius: 0.1 };

const randomOf = (seed: number): (() => number) => {
    let state = seed * 7919 + 13;
    return () => {
        state = (state + 0x6D2B79F5) | 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
};

class RandomSketch {
    private readonly random: () => number;
    private readonly more: () => number;

    constructor(seed: number, private readonly sway: number, private readonly isWide: boolean) {
        this.random = randomOf(seed);
        this.more = randomOf(seed + MORE_SEED);
    }

    make(): RoughSketch | undefined {
        const open = this.pen();
        const start: [number, number] | undefined = this.isMet(0.5) ? undefined : [this.signed(1, 10), this.signed(1, 10)];
        const isClosedByLine = this.isWide && open[open.length - 1]!.type !== "close";
        const pen: Command[] = isClosedByLine ? [...open, { type: "line", id: "last", to: start ?? [0, 0] }] : open;
        const exact = { pen, ...(start === undefined ? {} : { start }) };
        const wanted = this.drawn(exact);
        if (wanted === undefined) {
            return undefined;
        }
        const constraints = [...this.constraintsOf(pen, wanted), ...(this.isWide ? this.moreConstraintsOf(pen, wanted) : []), ...(isClosedByLine ? [{ type: "coincident", of: [`${pen[wanted[0]!.owner]!.id!}.start`, "last.end"] } satisfies Constraint] : [])];
        const rough = { ...(start === undefined ? {} : { start: this.swayed(start) as [number, number] }), pen: pen.map(command => this.roughOf(command)) };
        return this.drawn(rough) === undefined ? undefined : { sketch: sketchOf(rough.pen, constraints, rough), wanted };
    }

    private drawn(sketch: Pick<Sketch, "start" | "pen">): Piece[] | undefined {
        try {
            return piecesOf(sketch, undefined, false);
        } catch {
            return undefined;
        }
    }

    private pen(): Command[] {
        const count = 2 + Math.floor(this.random() * 5);
        const pen: Command[] = [];
        for (let index = 0; index < count; index++) {
            const type = TYPES[Math.floor(this.random() * TYPES.length)]!;
            pen.push(this.command(index === 0 && type.startsWith("tangent") ? "line" : type, `c${index}`));
            if (index < count - 1 && this.isMet(CORNER_SHARE)) {
                pen.push(CORNER);
            }
        }
        return this.isMet(0.5) ? [...pen, { type: "close", id: "last" }] : pen;
    }

    private command(type: typeof TYPES[number], id: string): Command {
        const relative = this.isMet(RELATIVE_SHARE) ? { relative: true } : {};
        switch (type) {
            case "hLine":
            case "vLine":
                return { type, id, length: this.signed(5, 20) };
            case "polarLine":
                return { type, id, length: this.signed(5, 20), angle: this.signed(5, 170) };
            case "tangentLine":
                return { type, id, length: this.between(5, 20) };
            case "threePointArc":
                return { type, id, through: this.place(), to: this.place(), ...relative };
            case "sagittaArc":
                return { type, id, to: this.place(), sagitta: this.signed(1, 12), ...relative };
            case "bulgeArc":
                return { type, id, to: this.place(), bulge: this.signed(0.2, 1.8), ...relative };
            case "quadratic":
                return { type, id, control: this.place(), to: this.place(), ...relative };
            case "cubic":
                return { type, id, control1: this.place(), control2: this.place(), to: this.place(), ...relative };
            default:
                return { type, id, to: this.place(), ...relative };
        }
    }

    private constraintsOf(pen: readonly Command[], wanted: readonly Piece[]): Constraint[] {
        return wanted.flatMap((piece): Constraint[] => {
            const id = pen[piece.owner]!.id!;
            const size: Constraint[] = piece.kind === "line" ? [{ type: "length", of: [id], value: distance2(piece.from, piece.to) }] : piece.kind === "arc" ? [{ type: "radius", of: [id], value: piece.radius }] : [];
            return [
                ...(this.isMet(0.5) ? size : []),
                ...(this.isMet(0.4) ? [{ type: "distanceX", of: ["origin", `${id}.end`], value: piece.to[0] } satisfies Constraint] : []),
                ...(this.isMet(0.4) ? [{ type: "distanceY", of: [`${id}.start`, `${id}.end`], value: piece.to[1] - piece.from[1] } satisfies Constraint] : []),
                ...(piece.kind === "arc" && this.isMet(0.3) ? [{ type: "distanceY", of: ["origin", `${id}.centre`], value: piece.center[1] } satisfies Constraint] : []),
            ];
        });
    }

    private moreConstraintsOf(pen: readonly Command[], wanted: readonly Piece[]): Constraint[] {
        const held = Math.floor(this.more() * wanted.length * 2);
        return wanted.flatMap((piece, index): Constraint[] => {
            const id = pen[piece.owner]!.id!;
            return [
                ...(piece.kind === "line" && this.more() < 0.3 ? [{ type: "angle", of: ["xAxis", id], value: degreesOf(Math.atan2(piece.to[1] - piece.from[1], piece.to[0] - piece.from[0])) } satisfies Constraint] : []),
                ...(this.more() < 0.2 && Math.abs(piece.to[1]) > CLEAR_OF_THE_AXIS ? [{ type: "distance", of: [`${id}.end`, "xAxis"], value: Math.abs(piece.to[1]) } satisfies Constraint] : []),
                ...(index === held ? [{ type: "fixed", of: [`${id}.end`] } satisfies Constraint] : []),
            ];
        });
    }

    private roughOf(command: Command): Command {
        return command === CORNER ? command : { ...command, ...Object.fromEntries(Object.entries(command).filter(([key]) => !TEXTS.has(key)).map(([key, value]: [string, unknown]) => [key, this.swayed(value)])) };
    }

    private swayed(value: unknown): unknown {
        if (Array.isArray(value)) {
            return value.map(inner => this.swayed(inner));
        }
        const number = value as number;
        return this.isMet(HELD_SHARE) ? String(number) : number * (1 + this.sway * (this.random() - 0.5)) + this.sway * (this.random() - 0.5);
    }

    private place(): [number, number] {
        return [this.signed(4, 20), this.signed(4, 20)];
    }

    private isMet(share: number): boolean {
        return this.random() < share;
    }

    private between(low: number, high: number): number {
        return low + (high - low) * this.random();
    }

    private signed(low: number, high: number): number {
        return (this.isMet(0.5) ? -1 : 1) * this.between(low, high);
    }
}

export const roughSketch = (seed: number, sway: number, isWide = false): RoughSketch | undefined => new RandomSketch(seed, sway, isWide).make();

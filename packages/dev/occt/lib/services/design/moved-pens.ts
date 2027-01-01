import type * as Inputs from "@bitbybit-dev/base/lib/api/inputs";
import { clamped, degreesOf, radiansOf, roundedTo, shortestAngle } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { affineBetween2, affinePoint2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/affine2";
import { add2, distance2, length2, polar2, scale2, subtract2 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type * as Models from "../../api/models";
import type { ArcPiece, Vec2 } from "../sketch/outline";
import { arcAbout, arcPoint } from "../sketch/outline";
import { controlsOf, writtenControls } from "./constrained-pens";
import { FULL_TURN } from "./constants";
import { DECIMAL, KEPT_DIGITS, NEAREST_TO_AN_END, SWEEPS_OF_A_BULGE } from "./sketch-constraints.constants";
import type { CommandOf, ConstrainedPens, CurvePiece, DrawnCommand, DrawnCurve, DrawnPen, DrawnPoint, Loop, MovedCommand, MovedDrawing, Pair, PenCommand, SketchPoint, SolvedPlaces, WrittenNumber, WrittenPair } from "./sketch-constraints-types";

class PenMoving {
    private readonly least: number;

    constructor(private readonly solved: SolvedPlaces) {
        this.least = Math.pow(DECIMAL, -this.placesKept());
    }

    move({ loop, start, startId, commands }: DrawnPen): Loop {
        const first = commands[0]!;
        if (first.written.type === "circle" || first.written.type === "gear" || first.written.type === "rack") {
            return { ...loop, pen: [this.movedAlone(first.written, first, startId)] };
        }
        const begun = loop.start === undefined ? undefined : this.pair(loop.start, start, this.at(startId));
        let cursor = begun?.value ?? start;
        const pen: PenCommand[] = [];
        for (const command of commands) {
            const { piece, from, to } = command;
            if (piece === undefined || from === undefined || to === undefined) {
                pen.push(command.written);
                continue;
            }
            const moved = this.moved({ ...command, piece, from, to }, cursor);
            pen.push(moved.written);
            cursor = moved.cursor;
        }
        return { ...loop, ...(begun === undefined ? {} : { start: begun.written }), pen };
    }

    movePoint({ written, at }: DrawnPoint): SketchPoint {
        return { ...written, at: this.pair(written.at, at, this.at(written.id)).written };
    }

    private movedAlone(written: CommandOf<"circle" | "gear" | "rack">, { given, name }: DrawnCommand, placeId: string): PenCommand {
        if (written.type === "rack") {
            return { ...written, start: this.pair(written.start, given["start"] as Vec2, this.at(placeId)).written };
        }
        const centre = this.pair(written.centre, given["centre"] as Vec2, this.at(placeId)).written;
        return written.type === "gear" ? { ...written, centre } : { ...written, centre, radius: this.number(written.radius, given["radius"] as number, this.solved.radii.get(name)!).written };
    }

    private moved(curve: DrawnCurve, cursor: Vec2): MovedCommand {
        const { written, given, piece } = curve;
        const end = this.at(curve.to);
        switch (written.type) {
            case "hLine":
            case "vLine": {
                const along = written.type === "hLine" ? 0 : 1;
                const length = this.number(written.length, given["length"] as number, end[along] - cursor[along]);
                return { written: { ...written, length: length.written }, cursor: add2(cursor, along === 0 ? [length.value, 0] : [0, length.value]) };
            }
            case "polarLine":
                return this.movedPolarLine(written, given, end, cursor);
            case "tangentLine": {
                const way = subtract2(end, this.at(curve.from));
                const length = this.number(written.length, given["length"] as number, length2(way));
                return { written: { ...written, length: length.written }, cursor: add2(cursor, scale2(way, length.value / length2(way))) };
            }
            case "line":
            case "tangentArc": {
                const to = this.place(written.to, given["to"] as Vec2, end, cursor, written.relative);
                return { written: { ...written, to: to.written }, cursor: to.value };
            }
            case "threePointArc":
            case "sagittaArc":
            case "bulgeArc":
                return this.movedArc(written, curve, piece as ArcPiece, cursor);
            case "quadratic":
            case "cubic":
                return this.movedCurve(written, curve, cursor);
            default:
                return { written, cursor: end };
        }
    }

    private movedPolarLine(written: CommandOf<"polarLine">, given: DrawnCommand["given"], end: Vec2, cursor: Vec2): MovedCommand {
        const way = subtract2(end, cursor);
        const [drawnLength, drawnAngle] = [given["length"] as number, given["angle"] as number];
        const isBackward = drawnLength < 0;
        const turned = degreesOf(isBackward ? Math.atan2(-way[1], -way[0]) : Math.atan2(way[1], way[0]));
        const length = this.number(written.length, drawnLength, isBackward ? -distance2(end, cursor) : distance2(end, cursor));
        const angle = this.number(written.angle, drawnAngle, shortestAngle(drawnAngle, turned, FULL_TURN), radiansOf(length2(way)));
        return { written: { ...written, length: length.written, angle: angle.written }, cursor: add2(cursor, polar2(length.value, radiansOf(angle.value))) };
    }

    private movedArc(written: CommandOf<"threePointArc" | "sagittaArc" | "bulgeArc">, { given, name, from, to }: DrawnCurve, drawn: ArcPiece, cursor: Vec2): MovedCommand {
        const arc = arcAbout(this.at(`${name}.centre`), this.at(from), this.at(to), drawn.sweep > 0, drawn.owner);
        const end = this.place(written.to, given["to"] as Vec2, arc.to, cursor, written.relative);
        if (written.type === "bulgeArc") {
            const bulge = this.number(written.bulge, given["bulge"] as number, Math.tan(arc.sweep / SWEEPS_OF_A_BULGE), distance2(arc.from, arc.to) / 2);
            return { written: { ...written, to: end.written, bulge: bulge.written }, cursor: end.value };
        }
        if (written.type === "sagittaArc") {
            const sagitta = Math.sign(-arc.sweep) * arc.radius * (1 - Math.cos(arc.sweep / 2));
            return { written: { ...written, to: end.written, sagitta: this.number(written.sagitta, given["sagitta"] as number, sagitta).written }, cursor: end.value };
        }
        const drawnThrough = written.relative === true ? add2(drawn.from, given["through"] as Vec2) : given["through"] as Vec2;
        const share = arcAbout(drawn.center, drawn.from, drawnThrough, drawn.sweep > 0, drawn.owner).sweep / drawn.sweep;
        const isStill = [[arc.from, drawn.from], [arc.to, drawn.to], [arc.center, drawn.center]].every(([now, before]) => distance2(now!, before!) < this.least);
        const through = this.solved.points.get(`${name}.through`) ?? arcPoint(arc, isStill ? share : clamped(share, NEAREST_TO_AN_END, 1 - NEAREST_TO_AN_END));
        return { written: { ...written, through: this.place(written.through, given["through"] as Vec2, through, cursor, written.relative).written, to: end.written }, cursor: end.value };
    }

    private movedCurve(written: CommandOf<"quadratic" | "cubic">, { given, name, piece, from, to }: DrawnCurve, cursor: Vec2): MovedCommand {
        const ends = [this.at(from), this.at(to)] as const;
        const along = affineBetween2([piece.from, piece.to], ends);
        const controls = controlsOf(piece as CurvePiece).map(([key, place], index) => {
            const moved = this.solved.points.get(`${name}.${key}`) ?? affinePoint2(along, place);
            return [key, this.place(writtenControls(written)[index]!, given[key] as Vec2, moved, cursor, written.relative).written];
        });
        const end = this.place(written.to, given["to"] as Vec2, ends[1], cursor, written.relative);
        return { written: { ...written, ...Object.fromEntries(controls) as object, to: end.written }, cursor: end.value };
    }

    private place(written: Pair, given: Vec2, solved: Vec2, cursor: Vec2, relative: boolean | undefined): WrittenPair {
        if (relative !== true) {
            return this.pair(written, given, solved);
        }
        const offset = this.pair(written, given, subtract2(solved, cursor));
        return { written: offset.written, value: add2(cursor, offset.value) };
    }

    private pair(written: Pair, given: Vec2, solved: Vec2): WrittenPair {
        const [x, y] = [this.number(written[0], given[0], solved[0]), this.number(written[1], given[1], solved[1])];
        return { written: [x.written, y.written], value: [x.value, y.value] };
    }

    private number(written: Models.OCCT.DesignNumber, given: number, solved: number, reach = 1): WrittenNumber {
        if (typeof written === "string") {
            return { written, value: given };
        }
        const value = Math.abs(solved - given) * reach < this.least ? given : roundedTo(solved, this.placesKept(reach));
        return { written: value, value };
    }

    private placesKept(reach = 1): number {
        return KEPT_DIGITS - Math.ceil(Math.log10(this.solved.size / reach));
    }

    private at(id: string): Vec2 {
        return this.solved.points.get(id)!;
    }
}

export const movedPens = ({ pens, places }: ConstrainedPens, { points, circles = [], arcs = [] }: Inputs.Constraints.ConstrainedSketch): MovedDrawing => {
    const centers = new Set(arcs.map(({ center }) => center));
    const written = [...points.flatMap(({ id, at }) => (centers.has(id) ? [] : at)), ...circles.map(({ radius }) => radius)];
    const moving = new PenMoving({
        points: new Map(points.map(({ id, at }) => [id, at])),
        radii: new Map(circles.map(({ id, radius }) => [id, radius])),
        size: written.reduce((most, value) => Math.max(most, Math.abs(value)), 0) || 1,
    });
    return { loops: pens.map(pen => moving.move(pen)), points: places.map(place => moving.movePoint(place)) };
};

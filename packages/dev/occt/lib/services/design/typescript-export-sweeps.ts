import type * as Models from "../../api/models";
import { FULL_TURN } from "./constants";
import { leavesOutUnstopped } from "./extrude-ending";
import { unitVector } from "./placement";
import { pointer } from "./problems";
import type { DesignEndingTrace, DesignRun, DesignTrace } from "./state";
import type { Sweeping } from "./steps-types";
import type { FartherCode, SweepCodeWriting } from "./typescript-export-types";
import { awayCode, groupedCode, negatedCode, scaledCode } from "./typescript-text";
import { directionOf, pointOf } from "./values";

type Extrude = Models.OCCT.DesignExtrudeFeature;
type Revolve = Models.OCCT.DesignRevolveFeature;

export class SweepCodeWriter {
    constructor(private readonly writing: SweepCodeWriting, private readonly run: DesignRun, private readonly trace: ReadonlyMap<string, DesignTrace>) {}

    write(feature: Sweeping, path: string, farther: readonly FartherCode[] = []): string {
        const { outline, variable } = this.writing;
        switch (feature.type) {
            case "extrude":
                return this.extrude(feature, path, farther);
            case "revolve":
                return this.revolve(feature, path);
            case "sweep": {
                const spine = outline(feature.path);
                return `occt.operations.pipe({ shape: ${spine}, shapes: [${variable(feature.profile)}] })`;
            }
            default:
                return `occt.operations.loft({ shapes: [${feature.profiles.map(profile => variable(profile)).join(", ")}], makeSolid: ${feature.solid !== false} })`;
        }
    }

    private reachPast(feature: Extrude, lean: number, farther: readonly FartherCode[]): string {
        const { fresh, line, variable } = this.writing;
        const { origin } = this.run.sketches.get(feature.profile)!.frame;
        const box = fresh(feature.id, "Box");
        line(`const ${box} = await occt.operations.boundingBoxOfShape({ shape: ${variable(feature.body!)} });`);
        const reach = fresh(feature.id, "Reach");
        const past = [`Math.hypot(...${box}.size)`, awayCode(box, origin.map(coordinate => groupedCode(String(coordinate)))), ...farther.map(code => code(box))].join(" + ");
        line(`const ${reach} = ${lean === 1 ? past : `(${past}) / ${lean}`};`);
        return reach;
    }

    private prism(sketch: string, along: readonly number[], before: string | undefined, length: string): string {
        const profile = before === undefined ? sketch : `await occt.transforms.translate({ shape: ${sketch}, translation: ${scaledCode(along, negatedCode(before))} })`;
        return `occt.operations.extrude({ shape: ${profile}, direction: ${scaledCode(along, length)} })`;
    }

    private extrude(feature: Extrude, path: string, farther: readonly FartherCode[]): string {
        const { code, variable } = this.writing;
        const vector = this.run.base.vector;
        const { normal } = this.run.sketches.get(feature.profile)!;
        const towards = feature.direction === undefined ? normal : unitVector(directionOf(feature.direction, this.run.parameters, pointer(path, "direction")), pointer(path, "direction"), this.run.base);
        const along = feature.flip === true ? vector.neg({ vector: [...towards] }) : towards;
        const lean = Math.abs(vector.dot({ first: [...towards], second: normal }));
        const sketch = variable(feature.profile);
        const ending = this.trace.get(path)?.ending;
        if (ending !== undefined) {
            return this.ended(feature, ending, sketch, along);
        }
        const second = feature.secondDistance === undefined ? undefined : code(feature.secondDistance);
        if (feature.distance === undefined) {
            const reach = this.reachPast(feature, lean, farther);
            return feature.symmetric === true ? this.prism(sketch, along, reach, `2 * ${reach}`) : this.prism(sketch, along, second, second === undefined ? reach : `${reach} + ${groupedCode(second)}`);
        }
        const distance = code(feature.distance);
        if (second === undefined) {
            return this.prism(sketch, along, feature.symmetric === true ? `${groupedCode(distance)} / 2` : undefined, distance);
        }
        const before = this.otherWay(feature.distance, second);
        return this.prism(sketch, along, before, `${groupedCode(distance)} + ${groupedCode(before)}`);
    }

    private ended(feature: Extrude, { body, face }: DesignEndingTrace, sketch: string, along: readonly number[]): string {
        const { fresh, line, shapeOf } = this.writing;
        let until = shapeOf(body);
        if (face !== undefined) {
            const named = fresh(feature.id, "Until");
            line(`const ${named} = await occt.shapes.face.getFace({ shape: ${until}, index: ${face} });`);
            until = named;
        }
        return `occt.operations.extrudeUntil({ shape: ${sketch}, until: ${until}, direction: [${along.join(", ")}]${leavesOutUnstopped(feature) ? ", skipUnstopped: true" : ""} })`;
    }

    private revolve(feature: Revolve, path: string): string {
        const { code, fresh, line, variable } = this.writing;
        const origin = pointOf(feature.axis.origin, this.run.parameters, pointer(path, "axis", "origin"));
        const axis = code(feature.axis.direction);
        const atOrigin = origin.every(coordinate => coordinate === 0);
        let profile = variable(feature.profile);
        if (!atOrigin) {
            const moved = fresh(feature.id, "Moved");
            line(`const ${moved} = await occt.transforms.translate({ shape: ${profile}, translation: [${feature.axis.origin.map(coordinate => negatedCode(code(coordinate))).join(", ")}] });`);
            profile = moved;
        }
        const angle = feature.angle === undefined ? String(FULL_TURN) : code(feature.angle);
        const before = this.turnedBack(feature, angle);
        if (before !== undefined) {
            const started = fresh(feature.id, "Started");
            line(`const ${started} = await occt.transforms.rotate({ shape: ${profile}, axis: ${axis}, angle: ${negatedCode(before)} });`);
            profile = started;
        }
        const turn = `occt.operations.revolve({ shape: ${profile}, angle: ${before === undefined || feature.symmetric === true ? angle : `${groupedCode(angle)} + ${groupedCode(before)}`}, direction: ${axis}, copy: false })`;
        if (atOrigin) {
            return turn;
        }
        const turned = fresh(feature.id, "Turned");
        line(`const ${turned} = await ${turn};`);
        return `occt.transforms.translate({ shape: ${turned}, translation: ${code(feature.axis.origin)} })`;
    }

    private turnedBack(feature: Revolve, angle: string): string | undefined {
        if (feature.symmetric === true) {
            return `${groupedCode(angle)} / 2`;
        }
        if (feature.secondAngle === undefined) {
            return undefined;
        }
        const second = this.writing.code(feature.secondAngle);
        return this.otherWay(feature.angle!, second);
    }

    private otherWay(first: Models.OCCT.DesignNumber, second: string): string {
        if (typeof first === "number") {
            return first < 0 ? negatedCode(second) : second;
        }
        return `Math.sign(${this.writing.code(first)}) * ${groupedCode(second)}`;
    }
}

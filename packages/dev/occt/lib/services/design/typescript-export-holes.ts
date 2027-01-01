import type * as Models from "../../api/models";
import { sizeOf } from "./holes";
import type { DesignPlanePlacement, HoleSize } from "./hole-types";
import { tripleOf } from "./placement";
import type { DesignRun, DesignTrace } from "./state";
import type { HoleCodeWriting, HoleLayout } from "./typescript-export-types";
import { groupedCode, movedCode, numbersCode, scaledParts } from "./typescript-text";

type Hole = Models.OCCT.DesignHoleFeature;

export class HoleCodeWriter {
    constructor(private readonly writing: HoleCodeWriting, private readonly run: DesignRun, private readonly trace: ReadonlyMap<string, DesignTrace>) {}

    write(feature: Hole, path: string): void {
        this.drill(feature, path, this.framesCode(feature, path));
    }

    drill(feature: Hole, path: string, frames: string): void {
        const { code, line, variable } = this.writing;
        const body = variable(feature.body);
        const size = sizeOf(feature, path, this.run);
        const [method, mouth] = this.mouthCode(feature, size);
        const diameter = feature.diameter === undefined ? String(size.diameter) : code(feature.diameter);
        line(`${body} = await occt.features.${method}({ shape: ${body}, frames: ${frames}, diameter: ${diameter}, depth: ${code(feature.depth ?? 0)}, tipAngle: ${code(feature.tipAngle ?? 0)}${mouth}${this.trace.get(path)!.startsAtFrame === true ? ", startsAtFrame: true" : ""} });`);
    }

    framesCode(feature: Hole, path: string): string {
        const layout = this.layoutOf(feature);
        const frames = "frame" in layout.on ? this.framesInFrame(feature, layout, layout.on.frame) : this.framesAlongAxes(feature, layout, path);
        return `[${frames.join(", ")}]`;
    }

    private layoutOf({ on, at = [] }: Hole): HoleLayout {
        const { code } = this.writing;
        if (!("sketch" in on)) {
            return { on, positions: at.map(position => Array.isArray(position) ? [code(position[0]), code(position[1])] : [code(position.x), code(position.y)]) };
        }
        const sketch = this.run.features.get(on.sketch)!.feature as Models.OCCT.DesignSketchFeature;
        const places = new Map(sketch.points!.map(({ id, at: [x, y] }): [string, [string, string]] => [id, [code(x), code(y)]]));
        return { on: sketch.on, positions: (on.points ?? [...places.keys()]).map(id => places.get(id)!) };
    }

    private framesAlongAxes(feature: Hole, { on, positions }: HoleLayout, path: string): string[] {
        const { vector } = this.run.base;
        const { origin, normal, direction } = this.trace.get(path)!.frame!;
        const across = tripleOf(vector.cross({ first: normal, second: direction }));
        const facing = numbersCode(feature.flip === true ? tripleOf(vector.neg({ vector: normal })).map(component => component + 0) : normal);
        const start = "plane" in on ? this.planeOrigin(on, normal) : origin.map(String);
        return positions.map(([x, y]) => {
            const place = start.map((from, axis) => movedCode(from, [[direction[axis]!, groupedCode(x)], [across[axis]!, groupedCode(y)]]));
            return `{ origin: [${place.join(", ")}], normal: ${facing}, direction: ${numbersCode(direction)} }`;
        });
    }

    private planeOrigin({ offset }: DesignPlanePlacement, normal: readonly number[]): string[] {
        return offset === undefined ? ["0", "0", "0"] : scaledParts(normal, groupedCode(this.writing.code(offset)));
    }

    private framesInFrame(feature: Hole, { positions }: HoleLayout, { origin, normal, direction }: Models.OCCT.DesignFrame): string[] {
        const { code, fresh, line } = this.writing;
        const start = fresh(feature.id, "Start");
        line(`const ${start}: Bit.Inputs.Base.Frame = { origin: ${code(origin)}, normal: ${code(normal)}, direction: ${code(direction)} };`);
        const facing = feature.flip === true ? `bitbybit.frame.flip({ frame: ${start} })` : start;
        return positions.map(([x, y]) => `{ ...${facing}, origin: bitbybit.frame.pointToWorld({ frame: ${start}, point: [${x}, ${y}, 0] }) }`);
    }

    private mouthCode(feature: Hole, { counterbore, countersink }: HoleSize): [string, string] {
        const { code } = this.writing;
        if (counterbore !== undefined) {
            const { diameter, depth } = feature.counterbore ?? counterbore;
            return ["counterboredHoles", `, counterboreDiameter: ${code(diameter)}, counterboreDepth: ${code(depth)}`];
        }
        if (countersink !== undefined) {
            const { diameter, angle } = feature.countersink ?? countersink;
            return ["countersunkHoles", `, countersinkDiameter: ${code(diameter)}, countersinkAngle: ${code(angle)}`];
        }
        return ["holes", ""];
    }
}

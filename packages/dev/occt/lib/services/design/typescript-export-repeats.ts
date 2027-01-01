import type * as Models from "../../api/models";
import { FULL_TURN } from "./constants";
import { unitVector } from "./placement";
import { pointer } from "./problems";
import { asSweep, inTurn, isDrilled, originalsCount, repeatsFeatures } from "./repeats";
import type { Repeatable, RepeatableSweep, Repeating, RepeatingFeatures } from "./repeats-types";
import type { DesignRun } from "./state";
import type { FartherCode, RepeatCodeWriting, RepeatedCode, RepeatedHoleCode, RepeatedToolCode } from "./typescript-export-types";
import { awayCode, groupedCode, joinCode, scaledCode } from "./typescript-text";
import { directionOf, numberOf } from "./values";

function isHoles(copies: RepeatedCode): copies is RepeatedHoleCode {
    return "hole" in copies;
}

function goTogether(first: RepeatedCode, second: RepeatedCode): boolean {
    return isHoles(first) ? isHoles(second) && first.hole === second.hole : !isHoles(second) && first.join === second.join;
}

function itemsOf(group: readonly RepeatedCode[]): string {
    return group.map(({ items }) => items).join(", ");
}

export class RepeatCodeWriter {
    private readonly tools = new Map<string, string>();
    private readonly counted = new Map<string, number>();

    constructor(private readonly writing: RepeatCodeWriting, private readonly run: DesignRun) {}

    made(id: string, tool: string): void {
        this.tools.set(id, tool);
    }

    write(feature: Repeating, path: string): void {
        const { line, variable } = this.writing;
        const body = variable(feature.body);
        if (repeatsFeatures(feature)) {
            inTurn(this.copiesOfFeatures(feature, path, []), goTogether).forEach(group => {
                const [first] = group;
                if (isHoles(first)) {
                    this.writing.drill(first.hole, first.path, `[${itemsOf(group)}]`);
                } else {
                    line(`${body} = await ${joinCode(body, first.join, itemsOf(group))};`);
                }
            });
            return;
        }
        const { items } = this.copiesOf(feature, path, { items: body, join: "add" });
        line(feature.type === "mirror" && feature.keepOriginal === false ? `${body} = ${items};` : `${body} = await ${joinCode(body, "add", items)};`);
    }

    private copiesOfFeatures(feature: RepeatingFeatures, path: string, farther: readonly FartherCode[]): RepeatedCode[] {
        const reach = [...farther, this.fartherCode(feature)];
        return feature.features.filter(id => originalsCount(id, this.run, this.counted) > 0).flatMap(id => this.originals(id, reach)).map(original => isHoles(original) ? this.holesOf(feature, path, original) : this.copiesOf(feature, path, original));
    }

    private originals(id: string, farther: readonly FartherCode[]): RepeatedCode[] {
        const { feature, path } = this.run.features.get(id)!;
        if (repeatsFeatures(feature)) {
            return this.copiesOfFeatures(feature, path, farther);
        }
        if (isDrilled(feature as Repeatable)) {
            const hole = feature as Models.OCCT.DesignHoleFeature;
            const frames = this.writing.fresh(id, "Frames");
            this.writing.line(`const ${frames}: Bit.Inputs.Base.Frame[] = ${this.writing.framesOf(hole, path)};`);
            return [{ items: `...${frames}`, hole, path }];
        }
        const sweep = asSweep(feature as RepeatableSweep);
        const goesThrough = sweep.type === "extrude" && sweep.through === true;
        const join = sweep.body !== undefined && sweep.join === "cut" ? "cut" : "add";
        const kept = goesThrough ? undefined : this.tools.get(id);
        if (kept !== undefined) {
            return [{ items: kept, join }];
        }
        const code = this.writing.sweep(sweep, path, farther);
        const tool = this.writing.fresh(id, "Tool");
        this.writing.line(`const ${tool} = await ${code};`);
        return [{ items: tool, join }];
    }

    private holesOf(feature: Repeating, path: string, { items, hole, path: holePath }: RepeatedHoleCode): RepeatedHoleCode {
        const { fresh, line } = this.writing;
        const list = fresh(feature.id, "Frames");
        const placed = `[${items}].map(frame => bitbybit.frame.fromMatrix({ transformation: [...bitbybit.frame.toMatrix({ frame }), ...${this.placingCode(feature, path)}] }))`;
        if (feature.type === "mirror") {
            line(`const ${list} = ${placed};`);
        } else {
            line(`const ${list} = [];`);
            line(`for (let copy = 1; copy < ${groupedCode(this.writing.code(feature.count))}; copy++) {`);
            line(`    ${list}.push(...${placed});`);
            line("}");
        }
        return { items: `...${list}`, hole, path: holePath };
    }

    private placingCode(feature: Repeating, path: string): string {
        const { code } = this.writing;
        switch (feature.type) {
            case "linearPattern":
                return `bitbybit.transforms.translationXYZ({ translation: ${this.shiftCode(feature, path)} })`;
            case "polarPattern":
                return `bitbybit.transforms.rotationCenterAxis({ angle: ${this.stepCode(feature, path)} * copy, axis: ${code(feature.axis.direction)}, center: ${code(feature.axis.origin)} })`;
            default:
                return `bitbybit.transforms.stretchDirFromCenter({ center: ${code(feature.plane.origin)}, direction: ${code(feature.plane.normal)}, scale: -1 })`;
        }
    }

    private shiftCode(feature: Models.OCCT.DesignLinearPatternFeature, path: string): string {
        const along = unitVector(directionOf(feature.direction, this.run.parameters, pointer(path, "direction")), pointer(path, "direction"), this.run.base);
        return scaledCode(along, `${groupedCode(this.writing.code(feature.spacing))} * copy`);
    }

    private copiesOf(feature: Repeating, path: string, { items, join }: RepeatedToolCode): RepeatedToolCode {
        const { fresh, line } = this.writing;
        const isList = items.startsWith("...");
        if (feature.type === "mirror" && !isList) {
            const image = fresh(feature.id, "Image");
            line(`const ${image} = await ${this.copyCode(feature, path, items)};`);
            return { items: image, join };
        }
        const list = fresh(feature.id, "Copies");
        const each = isList ? fresh(feature.id, "Each") : items;
        const copied = `${list}.push(await ${this.copyCode(feature, path, each)});`;
        line(`const ${list} = [];`);
        const loops = [...(isList ? [`for (const ${each} of [${items}]) {`] : []), ...(feature.type === "mirror" ? [] : [`for (let copy = 1; copy < ${groupedCode(this.writing.code(feature.count))}; copy++) {`])];
        loops.forEach((loop, depth) => line(`${"    ".repeat(depth)}${loop}`));
        line(`${"    ".repeat(loops.length)}${copied}`);
        loops.forEach((_, depth) => line(`${"    ".repeat(loops.length - 1 - depth)}}`));
        return { items: `...${list}`, join };
    }

    private copyCode(feature: Repeating, path: string, shape: string): string {
        const { code } = this.writing;
        switch (feature.type) {
            case "linearPattern":
                return `occt.transforms.translate({ shape: ${shape}, translation: ${this.shiftCode(feature, path)} })`;
            case "polarPattern":
                return `occt.transforms.rotateAroundCenter({ shape: ${shape}, angle: ${this.stepCode(feature, path)} * copy, center: ${code(feature.axis.origin)}, axis: ${code(feature.axis.direction)} })`;
            default:
                return `occt.transforms.mirrorAlongNormal({ shape: ${shape}, origin: ${code(feature.plane.origin)}, normal: ${code(feature.plane.normal)} })`;
        }
    }

    private stepCode(feature: Models.OCCT.DesignPolarPatternFeature, path: string): string {
        const { code } = this.writing;
        const angle = feature.angle === undefined ? FULL_TURN : numberOf(feature.angle, this.run.parameters, pointer(path, "angle"));
        const steps = Math.abs(angle) === FULL_TURN ? `(${code(feature.count)})` : `(${code(feature.count)} - 1)`;
        return `(${feature.angle === undefined ? String(FULL_TURN) : code(feature.angle)}) / ${steps}`;
    }

    private fartherCode(feature: Repeating): FartherCode {
        const { code } = this.writing;
        if (feature.type === "linearPattern") {
            return () => `Math.abs(${code(feature.spacing)}) * (${code(feature.count)} - 1)`;
        }
        const origin = feature.type === "mirror" ? feature.plane.origin : feature.axis.origin;
        return box => `2 * ${awayCode(box, origin.map(coordinate => groupedCode(code(coordinate))))}`;
    }
}

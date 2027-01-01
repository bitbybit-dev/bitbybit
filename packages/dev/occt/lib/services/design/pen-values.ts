import { isRecord } from "@bitbybit-dev/base";
import type * as Inputs from "../../api/inputs";
import type * as Models from "../../api/models";
import { DesignProblem, pointer } from "./problems";
import type { DesignValues } from "./values";
import { numberOf } from "./values";

export function evaluatedIn(value: unknown, path: string, parameters: DesignValues): unknown {
    if (typeof value === "number" || typeof value === "string") {
        return numberOf(value, parameters, path);
    }
    if (Array.isArray(value)) {
        return value.map((inner, index) => evaluatedIn(inner, pointer(path, index), parameters));
    }
    if (isRecord(value)) {
        return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, evaluatedIn(inner, pointer(path, key), parameters)]));
    }
    return value;
}

export function commandOf(command: Models.OCCT.DesignPenCommand, path: string, parameters: DesignValues): Models.OCCT.SketchCommand {
    const { type, id, ...rest } = command;
    return { type, ...(id === undefined ? {} : { id }), ...(evaluatedIn(rest, path, parameters) as Record<string, unknown>) } as Models.OCCT.SketchCommand;
}

export function pairOf(pair: readonly [Models.OCCT.DesignNumber, Models.OCCT.DesignNumber], path: string, parameters: DesignValues): Inputs.Base.Point2 {
    return [numberOf(pair[0], parameters, pointer(path, 0)), numberOf(pair[1], parameters, pointer(path, 1))];
}

export function startOf({ start }: Pick<Models.OCCT.DesignLoop, "start">, path: string, parameters: DesignValues): Inputs.Base.Point2 | undefined {
    return start === undefined ? undefined : pairOf(start, pointer(path, "start"), parameters);
}

export function circleRadiusOf(circle: Models.OCCT.DesignCircleCommand, path: string, parameters: DesignValues): number {
    const radius = numberOf(circle.radius, parameters, pointer(path, "radius"));
    if (!(radius > 0)) {
        throw new DesignProblem(pointer(path, "radius"), "a circle's radius is more than 0");
    }
    return radius;
}

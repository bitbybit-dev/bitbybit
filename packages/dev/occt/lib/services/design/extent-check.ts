import { DesignProblem, pointer } from "./problems";

type Given = Readonly<Record<string, unknown>>;

export function checkExtent(feature: Given, path: string, kinds: readonly string[]): void {
    const given = kinds.filter(kind => feature[kind] !== undefined);
    if (given.length !== 1) {
        throw new DesignProblem(path, `give exactly one of ${kinds.join(", ")}`);
    }
}

function refuseBeside(feature: Given, path: string, key: string, others: readonly string[], reason: string): void {
    if (feature[key] !== undefined && feature[key] !== false && others.some(other => feature[other] !== undefined && feature[other] !== false)) {
        throw new DesignProblem(pointer(path, key), reason);
    }
}

export function checkExtrudeExtent(feature: Given, path: string): void {
    checkExtent(feature, path, ["distance", "through", "until", "untilNext"]);
    if (feature["through"] === true && (feature["body"] === undefined || feature["join"] === undefined || feature["join"] === "add")) {
        throw new DesignProblem(pointer(path, "through"), "an extrude goes through a body it cuts or intersects: name the body, and cut or intersect as its join");
    }
    if (feature["untilNext"] === true && feature["body"] === undefined) {
        throw new DesignProblem(pointer(path, "untilNext"), "an extrude ends at the next faces of the body it changes: name the body, or end it at one face with until");
    }
    refuseBeside(feature, path, "flip", ["distance"], "flip turns an extrude that goes through or ends at a face; a distance below 0 goes the other way");
    refuseBeside(feature, path, "flip", ["symmetric"], "an extrude that is symmetric goes both ways, so there is nothing to flip");
    refuseBeside(feature, path, "symmetric", ["until", "untilNext"], "an extrude that ends at a face goes one way from its sketch: leave symmetric out");
    refuseBeside(feature, path, "secondDistance", ["until", "untilNext"], "an extrude that ends at a face goes one way from its sketch: add another extrude for the other side");
    refuseBeside(feature, path, "secondDistance", ["symmetric"], "an extrude that is symmetric goes as far to both sides: give a second distance or symmetric, not both");
}

export function checkRevolveTurn(feature: Given, path: string): void {
    refuseBeside(feature, path, "secondAngle", ["symmetric"], "a revolve that is symmetric turns as far to both sides: give a second angle or symmetric, not both");
    if (feature["secondAngle"] !== undefined && feature["angle"] === undefined) {
        throw new DesignProblem(pointer(path, "secondAngle"), "without an angle a revolve is a whole turn, which leaves nothing for a second: give the angle too");
    }
}

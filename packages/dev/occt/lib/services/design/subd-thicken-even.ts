import { InputError } from "@bitbybit-dev/base";
import { vectorAt } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { checkedCage } from "@bitbybit-dev/base/lib/api/services/helpers/subd/cage";
import { MAX_MAP_POINTS } from "@bitbybit-dev/base/lib/api/services/helpers/subd/subd.constants";
import type { SubdTopology } from "@bitbybit-dev/base/lib/api/services/helpers/subd/subd-types";
import { pointCountAt } from "@bitbybit-dev/base/lib/api/services/helpers/subd/subdivide";
import { edgeBetween, isBoundaryEdge, isBoundaryPoint, otherEnd } from "@bitbybit-dev/base/lib/api/services/helpers/subd/topology";
import type * as Inputs from "../../api/inputs";
import { bindingNamed, refusalNaming, withKernelRefusals } from "../base/kernel-refusals";
import { EVEN_SKIN_FIT_LEVEL, EVEN_SKIN_HOST_LEVELS, EVEN_SKIN_LEAST_TOLERANCE, EVEN_SKIN_ROUNDS, EVEN_SKIN_TOLERANCE } from "./constants";
import type { DesignRun } from "./state";
import type { AddedSkin, EvenSkinRecord, KeptSkin } from "./subd-types";

type Cage = Inputs.Base.SubdCage;

const TRIANGLE_CORNERS = 3;
const COORDINATES = 3;
const FIXED = -1;
const ON_SKIN = 1;
const OFF_SKIN = 2;
const PROPERTY = "evenThickness";
const FIT_REFUSALS = refusalNaming(bindingNamed("SubdFitToOffset"), PROPERTY);
const NOTE_DIGITS = 3;

const shown = (value: number): string => String(Number(value.toPrecision(NOTE_DIGITS)));

const firstSkinOf = (thick: Cage): [SubdTopology, number] => {
    const count = thick.points.length / 2;
    const faceCount = thick.faces.findIndex((corners) => corners.some((corner) => corner >= count));
    return [checkedCage({ points: thick.points.slice(0, count), faces: thick.faces.slice(0, faceCount) }, "cage.").level.topology, faceCount];
};

const addedSkinOf = (topology: SubdTopology, thick: Cage, faceCount: number): AddedSkin => {
    const count = topology.pointCount;
    const groups = new Int32Array(thick.points.length).fill(FIXED);
    const ringStarts = new Int32Array(thick.points.length + 1);
    const rings: number[] = [];
    let group = 0;
    for (let point = 0; point < thick.points.length; point++) {
        const source = point - count;
        if (source >= 0 && source < count && !isBoundaryPoint(topology, source)) {
            groups[point] = group++;
            for (let at = topology.pointEdgeStart[source]!; at < topology.pointEdgeStart[source + 1]!; at++) {
                rings.push(count + otherEnd(topology, topology.pointEdges[at]!, source));
            }
        }
        ringStarts[point + 1] = rings.length;
    }
    return {
        groups,
        ringStarts,
        rings: Int32Array.from(rings),
        faces: Uint8Array.from(thick.faces, (_, face) => face >= faceCount && face < 2 * faceCount ? 1 : 0),
    };
};

const smoothCreases = (thick: Cage, pointIndex: ReadonlyMap<string, number>, topology: SubdTopology): Pick<Cage, "creases" | "corners"> => {
    const count = topology.pointCount;
    const added = (id: string): number | undefined => {
        const point = pointIndex.get(id);
        return point !== undefined && point >= count ? point - count : undefined;
    };
    const creases = (thick.creases ?? []).filter((crease) => {
        const [a, b] = [added(crease.a), added(crease.b)];
        return a === undefined || b === undefined || isBoundaryEdge(topology, edgeBetween(topology, a, b));
    });
    const corners = (thick.corners ?? []).filter((corner) => {
        const point = added(corner);
        return point === undefined || isBoundaryPoint(topology, point);
    });
    return { creases, corners };
};

const countedOnSkin = (map: Inputs.Base.SubdMap, skin: AddedSkin): Int32Array => {
    const marks = new Uint8Array(map.limitPointCount);
    map.triangleFaces.forEach((face, triangle) => {
        const mark = skin.faces[face] === 1 ? ON_SKIN : OFF_SKIN;
        for (let corner = 0; corner < TRIANGLE_CORNERS; corner++) {
            const sample = map.triangles[triangle * TRIANGLE_CORNERS + corner]!;
            marks[sample] = Math.max(marks[sample]!, mark);
        }
    });
    return Int32Array.from(marks, mark => mark === ON_SKIN ? 1 : 0);
};

const keptSkinOf = (base: DesignRun["base"], smooth: Cage, faceCount: number): KeptSkin => {
    const map = base.subd.limit.compile({ cage: smooth, level: EVEN_SKIN_HOST_LEVELS });
    const values = base.subd.limit.evaluate({ map, points: smooth.points.flat() });
    const indices = map.triangles.filter((_, corner) => map.triangleFaces[Math.floor(corner / TRIANGLE_CORNERS)]! < faceCount);
    return { positions: Float64Array.from(values.subarray(0, COORDINATES * map.limitPointCount)), indices: Int32Array.from(indices) };
};

const toleranceOf = (thickness: number): number => Math.max(EVEN_SKIN_TOLERANCE * thickness, EVEN_SKIN_LEAST_TOLERANCE);

const fitSettings = (thickness: number): string => JSON.stringify({
    offset: -thickness,
    tolerance: toleranceOf(thickness),
    rounds: EVEN_SKIN_ROUNDS,
    facing: "against",
});

/** The notes a fit of an added skin `thickness` from the kept one leaves, from its `record`: none when its wall ended within the tolerance with no piece facing the kept skin. */
export const evenSkinNotes = (record: EvenSkinRecord, thickness: number): string[] => [
    ...(record.within ? [] : [`its second skin stays up to ${shown(record.worst)} off the thickness where ${shown(toleranceOf(thickness))} was asked: its cage has too few points to follow the first skin there, so thicken a finer cage for a closer wall`]),
    ...(record.stillFolded > 0 ? [`${record.stillFolded === 1 ? "a piece" : `${record.stillFolded} pieces`} of its second skin still ${record.stillFolded === 1 ? "faces" : "face"} the first after the fit: the wall there may cross itself, so thicken less or a finer cage`] : []),
];

/** Why `evenThickness` refuses a thickened cage of topology `thick`, naming how many points it would sample, or undefined when it can fit it. */
export function evenSkinRefusal(thick: SubdTopology): string | undefined {
    const points = pointCountAt(thick, EVEN_SKIN_HOST_LEVELS);
    return points > MAX_MAP_POINTS
        ? `the thickened cage's surface is sampled at ${points} points to fit, and at most ${MAX_MAP_POINTS} are; thicken it without ${PROPERTY}, or from a cage of fewer faces`
        : undefined;
}

/** The cage `thick` as `subd.edit.thicken` gives it (its kept skin's points first and their copies after, its kept skin's faces first, then their copies, then the rim), its added skin made smooth and fitted `thickness` from the kept skin's surface. Its border points stay. A fit that ends outside its tolerance, or with a piece still facing the kept skin, leaves a note in `run.notes`. A cage `evenSkinRefusal` refuses is refused under `evenThickness`, before anything is measured. */
export function evenSkin(run: Pick<DesignRun, "base" | "occ" | "notes">, thick: Cage, thickness: number): Cage {
    const checked = checkedCage(thick, "cage.");
    const refusal = evenSkinRefusal(checked.level.topology);
    if (refusal !== undefined) {
        throw new InputError(`\`${PROPERTY}\` cannot fit this cage: ${refusal}.`, PROPERTY);
    }
    const { base, occ } = run;
    const [topology, faceCount] = firstSkinOf(thick);
    const smooth: Cage = { ...thick, ...smoothCreases(thick, checked.pointIndex, topology) };
    const host = keptSkinOf(base, smooth, faceCount);
    const skin = addedSkinOf(topology, thick, faceCount);
    const map = base.subd.limit.compile({ cage: smooth, level: EVEN_SKIN_FIT_LEVEL });
    const fitted = withKernelRefusals(occ, () => occ.SubdFitToOffset(
        thick.points.flat(), map.rowStart, map.column, map.weight, map.triangles, countedOnSkin(map, skin),
        skin.groups, [], skin.ringStarts, skin.rings, host.positions, host.indices, fitSettings(thickness),
    ), FIT_REFUSALS);
    run.notes.push(...evenSkinNotes(JSON.parse(fitted.record) as EvenSkinRecord, thickness));
    return { ...smooth, points: thick.points.map((_, point) => vectorAt(fitted.points, point)) };
}

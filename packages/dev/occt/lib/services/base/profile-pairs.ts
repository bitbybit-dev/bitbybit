import type { TopoDS_Face, TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import { distance3, dot3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import type * as Inputs from "../../api/inputs";
import type { OccHelper } from "../../occ-helper";
import type { FilledProfile, Loop, ProfilePairing } from "./filled-profiles-types";
import { linedUpLoop } from "./lined-up-loops";
import type { LoopPair, LoopPlace, PlacedLoops, ProfileTurn } from "./profile-pairs-types";
import type { KernelObjects } from "./release-types";
import type { Box } from "./solid-results";
import { boxDiagonalOf, isBoxWithin, tightBoxOf } from "./solid-results";

type Point3 = Inputs.Base.Point3;
type Vector3 = Inputs.Base.Vector3;

const MIDDLE = 0.5;
const SAME_DISTANCE = 1e-6;
const LEAST_CROSSING = 1e-12;
const ALMOST_UPRIGHT = 0.1;
const CENTER: Point3 = [0, 0, 0];
const NO_TURN: ProfileTurn = { axis: [0, 0, 1], angle: 0 };

function normalOf(och: OccHelper, face: TopoDS_Face): Vector3 {
    return och.facesService.faceNormalOnUV({ shape: face, paramU: MIDDLE, paramV: MIDDLE });
}

function centresOf({ geomService }: OccHelper, shapes: readonly TopoDS_Shape[]): Point3[] {
    return geomService.lengthsAndCentres([...shapes]).map(({ centre }) => centre);
}

function facesBack(och: OccHelper, onto: Vector3, facing: Vector3, faces: readonly [TopoDS_Face, TopoDS_Face]): boolean {
    const { vector } = och.base;
    const agreement = vector.dot({ first: onto, second: facing });
    if (Math.abs(agreement) > ALMOST_UPRIGHT) {
        return agreement < 0;
    }
    const [start, end] = centresOf(och, faces);
    const across = vector.sub({ first: end!, second: start! });
    return vector.dot({ first: onto, second: across }) * vector.dot({ first: facing, second: across }) < 0;
}

function turnOnto(och: OccHelper, before: TopoDS_Face, next: TopoDS_Face): ProfileTurn {
    const { vector } = och.base;
    const [onto, facing] = [normalOf(och, before), normalOf(och, next)];
    const from = (facesBack(och, onto, facing, [before, next]) ? vector.neg({ vector: facing }) : facing) as Vector3;
    const axis = vector.normalized({ vector: vector.cross({ first: from, second: onto }) }) as Vector3 | undefined;
    return axis === undefined ? NO_TURN : { axis, angle: vector.angleBetween({ first: from, second: onto }) };
}

function placedWithin(och: OccHelper, around: TopoDS_Shape, points: readonly Point3[], { axis, angle }: ProfileTurn): Point3[] {
    const { transforms, point, vector } = och.base;
    const [middle] = centresOf(och, [around]);
    const reach = boxDiagonalOf(och.occ, around);
    const transformation = transforms.rotationCenterAxis({ center: CENTER, axis, angle });
    return point.transformPoints({ points: points.map(each => vector.div({ vector: vector.sub({ first: each, second: middle! }), scalar: reach }) as Point3), transformation });
}

function inSteps(amount: number): number {
    return Math.round(amount / SAME_DISTANCE);
}

function placesOf(och: OccHelper, { around, loops, holes }: PlacedLoops, turn: ProfileTurn): LoopPlace[] {
    const reach = boxDiagonalOf(och.occ, around);
    const boxOf = ({ wire }: Loop): Box => tightBoxOf(och.occ, wire);
    const openings = holes.flat().map(boxOf);
    return placedWithin(och, around, centresOf(och, loops.map(({ wire }) => wire)), turn).map((middle, index) => {
        const box = boxOf(loops[index]!);
        return {
            middle,
            width: inSteps(distance3(box.min, box.max) / reach),
            holes: holes[index]!.length,
            level: openings.filter(opening => isBoxWithin(box, opening, SAME_DISTANCE * reach)).length,
        };
    });
}

function levelsIn(places: readonly LoopPlace[]): string {
    return places.map(({ level }) => level).sort((one, other) => one - other).join();
}

function pairsOf(wanted: readonly LoopPlace[], offered: readonly LoopPlace[]): LoopPair[] {
    const nestAlike = levelsIn(wanted) === levelsIn(offered);
    return wanted.flatMap((place, want) => offered.map((other, offer) => ({
        want,
        offer,
        isOdd: place.holes !== other.holes || (nestAlike && place.level !== other.level),
        apart: inSteps(distance3(place.middle, other.middle)),
    })));
}

function nearestThenWidest(wanted: readonly LoopPlace[], offered: readonly LoopPlace[]): (one: LoopPair, other: LoopPair) => number {
    return (one, other) => Number(one.isOdd) - Number(other.isOdd)
        || one.apart - other.apart
        || wanted[other.want]!.width - wanted[one.want]!.width
        || offered[other.offer]!.width - offered[one.offer]!.width;
}

function runThroughEachOther(wanted: readonly [LoopPlace, LoopPlace], offered: readonly [LoopPlace, LoopPlace]): boolean {
    const [before, next] = [wanted, offered].map(([one, other]) => subtract3(one.middle, other.middle));
    return dot3(before!, next!) < -LEAST_CROSSING && offered[0].holes === offered[1].holes && offered[0].level === offered[1].level;
}

function apartAllAlong(order: readonly number[], wanted: readonly LoopPlace[], offered: readonly LoopPlace[]): number[] {
    const apart = [...order];
    let isSettled = false;
    while (!isSettled) {
        isSettled = true;
        for (let one = 0; one < apart.length; one++) {
            for (let other = one + 1; other < apart.length; other++) {
                if (runThroughEachOther([wanted[one]!, wanted[other]!], [offered[apart[one]!]!, offered[apart[other]!]!])) {
                    [apart[one], apart[other]] = [apart[other]!, apart[one]!];
                    isSettled = false;
                }
            }
        }
    }
    return apart;
}

function nearestOf(wanted: readonly LoopPlace[], offered: readonly LoopPlace[]): number[] {
    const order = new Map<number, number>();
    const taken = new Set<number>();
    pairsOf(wanted, offered).sort(nearestThenWidest(wanted, offered)).forEach(({ want, offer }) => {
        if (!order.has(want) && !taken.has(offer)) {
            order.set(want, offer);
            taken.add(offer);
        }
    });
    return apartAllAlong(wanted.map((_, want) => order.get(want)!), wanted, offered);
}

function orderLike(och: OccHelper, before: PlacedLoops, next: PlacedLoops, turn: () => ProfileTurn): number[] {
    if (next.loops.length < 2 || next.loops.length !== before.loops.length) {
        return next.loops.map((_, index) => index);
    }
    return nearestOf(placesOf(och, before, NO_TURN), placesOf(och, next, turn()));
}

function outlinesOf({ shape, regions }: FilledProfile): PlacedLoops {
    return { around: shape, loops: regions.map(([outline]) => outline!), holes: regions.map(([, ...holes]) => holes) };
}

function holesOf([outline, ...loops]: readonly Loop[]): PlacedLoops {
    return { around: outline!.wire, loops, holes: loops.map(() => []) };
}

function pairedLoops(och: OccHelper, wanted: readonly Loop[], loops: readonly Loop[], turn: () => ProfileTurn, own: KernelObjects["own"]): Loop[] {
    const holes = holesOf(loops);
    const paired = [loops[0]!, ...orderLike(och, holesOf(wanted), holes, turn).map(index => holes.loops[index]!)];
    return paired.map((loop, index) => {
        const before = wanted[index];
        return before === undefined ? loop : linedUpLoop(och, before, loop, {
            before: points => placedWithin(och, before.wire, points, NO_TURN),
            next: points => placedWithin(och, loop.wire, points, turn()),
        }, own);
    });
}

function likeTheOneBefore(och: OccHelper, before: FilledProfile, next: FilledProfile, own: KernelObjects["own"]): FilledProfile {
    let known: ProfileTurn | undefined;
    const turn = (): ProfileTurn => known ??= before.face === undefined || next.face === undefined ? NO_TURN : turnOnto(och, before.face, next.face);
    const regions = orderLike(och, outlinesOf(before), outlinesOf(next), turn).map(index => next.regions[index]!);
    return {
        ...next,
        regions: regions.map((loops, region) => {
            const wanted = before.regions[region];
            return wanted === undefined ? loops : pairedLoops(och, wanted, loops, turn, own);
        }),
    };
}

export function pairedProfiles(och: OccHelper, profiles: readonly FilledProfile[], pairing: ProfilePairing, own: KernelObjects["own"]): readonly FilledProfile[] {
    if (pairing === "inOrder") {
        return profiles;
    }
    const paired: FilledProfile[] = [];
    profiles.forEach(profile => paired.push(paired.length === 0 ? profile : likeTheOneBefore(och, paired.at(-1)!, profile, own)));
    return paired;
}

export function firstUnpaired(profiles: readonly FilledProfile[]): number | undefined {
    const loopCounts = profiles.map(({ regions }) => regions.map(loops => loops.length).join());
    const odd = loopCounts.findIndex(counts => counts !== loopCounts[0]);
    return odd === -1 ? undefined : odd;
}

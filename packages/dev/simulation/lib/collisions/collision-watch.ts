import type { Base } from "@bitbybit-dev/base";
import { InputError } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import { base, distanceOf } from "../kinematics/geometry";
import type { LengthUnit } from "../mechanisms/mechanism-types";
import { isUnit } from "../mechanisms/units";
import { BOUND_SLACK } from "./collisions.constants";
import { collisionMessage, nearnessLabel } from "./collision-wording";
import type { Body, CollisionAsked, Contact, PreparedShape, StandingBody } from "./collision-types";
import type { PreparedShapes } from "./prepared-shapes";
import { othersToMeet, sceneBodies } from "./scene-bodies";

const { frame, math, mesh, point, transforms } = base;

const standing = (body: Body, prepared: PreparedShape): StandingBody => {
    const transformation = transforms.combine({ transformation: [...frame.toMatrix({ frame: body.shape.frame }), body.matrix] });
    return { ...body, prepared, transformation, center: point.transformPoint({ point: prepared.center, transformation }) };
};

const sharedUnit = (poses: readonly Simulation.MechanismPose[]): LengthUnit | undefined => {
    const [unit, other] = [...new Set(poses.map(pose => pose.unit).filter(isUnit))];
    if (other !== undefined) {
        throw new InputError(`\`poses\` are in ${unit!} and in ${other}; bring their mechanisms to one unit with \`mechanisms.toUnit\` first.`, "poses");
    }
    return unit;
};

const pairKey = (first: Body, second: Body): string => JSON.stringify([first.name, second.name]);

export class CollisionWatch {
    private readonly modelled = new WeakMap<Simulation.LinkShape, PreparedShape | undefined>();
    private last: ReadonlyMap<string, Base.MeshClearance3> = new Map();
    private hasWaiting = false;

    constructor(private readonly shapes: PreparedShapes, private readonly asked: CollisionAsked) { }

    get isWaiting(): boolean {
        return this.hasWaiting;
    }

    reportAt(poses: readonly Simulation.MechanismPose[]): Simulation.CollisionReport {
        const { distance: asked, unit: from, allowed } = this.asked;
        const unit = sharedUnit(poses);
        const within = unit === undefined ? asked : math.convertLength({ value: asked, from, to: unit });
        const { bodies, bare, mayMeet } = sceneBodies(poses, allowed);
        const known = bodies.map(body => ({ body, prepared: this.shapes.of(body.shape, this.modelled) }));
        const contacts = this.contactsAmong(known.flatMap(({ body, prepared }) => (prepared === undefined ? [] : [standing(body, prepared)])), within, mayMeet);
        this.last = new Map(contacts.map(({ first, second, near }) => [pairKey(first, second), near]));
        const missing = known.filter(({ prepared }) => prepared === undefined).map(({ body }) => body);
        const touching = new Set(contacts.filter(({ near }) => near.distance === 0).flatMap(({ first, second }) => [first, second]));
        const pairs = contacts.map(({ first, second, near: { distance, point1, point2 } }): Simulation.NearBodies => ({
            first: first.name, second: second.name, distance, touching: distance === 0, label: nearnessLabel(distance, unit), point1, point2,
            outline: distance === 0 ? mesh.crossingLines({ mesh1: first.prepared.mesh, mesh2: second.prepared.mesh, transformation1: first.transformation, transformation2: second.transformation }) : [],
        }));
        const unchecked = [...bare, ...missing.map(({ name }) => name)];
        const loading = missing.filter(({ shape }) => this.shapes.isLoading(shape)).map(({ name }) => name);
        this.hasWaiting = loading.length > 0;
        return {
            within, pairs, unchecked, linkLength: (poses.find(({ joints }) => joints.length > 0) ?? poses[0])?.linkLength ?? 1, ...(unit === undefined ? {} : { unit }),
            bodies: [...new Set(contacts.flatMap(({ first, second }) => [first, second]))].map(body => ({ name: body.name, matrix: body.matrix, shape: body.shape, touching: touching.has(body) })),
            message: collisionMessage({ pairs, unchecked, loading, unit }),
        };
    }

    private contactsAmong(bodies: readonly StandingBody[], within: number, mayMeet: (first: Body, second: Body) => boolean): Contact[] {
        const others = othersToMeet(bodies);
        return bodies.flatMap((first, at) => others[at]!.flatMap((second): Contact[] => {
            const apart = distanceOf(first.center, second.center);
            const isFar = apart > first.prepared.radius + second.prepared.radius + within + BOUND_SLACK * Math.max(apart, ...first.center.map(Math.abs), ...second.center.map(Math.abs));
            const near = isFar || !mayMeet(first, second) ? undefined : mesh.clearance({
                mesh1: first.prepared.mesh, mesh2: second.prepared.mesh, transformation1: first.transformation, transformation2: second.transformation, within, before: this.last.get(pairKey(first, second)),
            });
            return near === undefined ? [] : [{ first, second, near }];
        }));
    }
}

import type { LiveValue } from "@bitbybit-dev/base";
import { Base } from "@bitbybit-dev/base";
import type { LinkShape } from "./mechanism-parts";
import type { MechanismPose } from "./poses-and-targets";

/**
 * Two things that may touch, for the `allowed` of a collision check. Each is the name of a link, of
 * an add-on or of a whole object of a cell. Where several links have one name, it is the one the report
 * tells by that name: the first is `cutter`, the next `cutter (2)`.
 * @beta
 */
export interface AllowedContact {
    /**
     * One of the two.
     */
    first: string;
    /**
     * What it may touch.
     */
    second: string;
}

/**
 * Two bodies nearer to each other than the distance asked for.
 * @beta
 */
export interface NearBodies {
    /**
     * The name of one body.
     */
    first: string;
    /**
     * The name of the other.
     */
    second: string;
    /**
     * How far apart they are, in the unit of the poses; 0 when they touch, cross, or one holds the other.
     */
    distance: number;
    /**
     * Whether they touch or cross.
     */
    touching: boolean;
    /**
     * How near they are in a few words, for a label: `touching`, or the distance with its unit.
     */
    label: string;
    /**
     * The point of the first body that is nearest to the second.
     */
    point1: Base.Point3;
    /**
     * The point of the second body that is nearest to the first.
     */
    point2: Base.Point3;
    /**
     * The lines along which their surfaces cut through each other, in no particular order. None when they
     * only touch or come near.
     */
    outline: Base.Line3[];
}

/**
 * One body that a collision check found near another: its shape and where it stands, for a drawing
 * that points it out.
 * @beta
 */
export interface WarnedBody {
    /**
     * The name of the body.
     */
    name: string;
    /**
     * The matrix that moves the modelled body there, sixteen numbers in column-major order.
     */
    matrix: Base.TransformMatrix;
    /**
     * Its shape, placed as it is modelled.
     */
    shape: LinkShape;
    /**
     * Whether it touches another body, and is not only near one.
     */
    touching: boolean;
}

/**
 * What a collision check found at the poses it was given. It says nothing about any other moment, or
 * about the way between two of them. A draw call points the bodies out.
 * @beta
 */
export interface CollisionReport {
    /**
     * How near two bodies had to be to be listed, in the unit of the poses.
     */
    within: number;
    /**
     * The unit of the poses and of every length here, when a mechanism tells one.
     */
    unit?: `${Base.unitOfLengthEnum}` | undefined;
    /**
     * How long the links are on average in the first of the poses that has joints: what a drawing sizes
     * its lines by.
     */
    linkLength: number;
    /**
     * Every two bodies nearer than that.
     */
    pairs: NearBodies[];
    /**
     * The bodies of those pairs, each once.
     */
    bodies: WarnedBody[];
    /**
     * The links that could not be checked, because they have no 3D shape or it is not loaded.
     */
    unchecked: string[];
    /**
     * The nearest pairs and what was not checked, in words. Empty when there is nothing to say, which is
     * no promise that a way is free.
     */
    message: string;
}

/**
 * Where the check gets the meshes of files from. An app that draws has one already; whoever uses this
 * package alone can hand its own to `SimulationService`.
 * @beta
 */
export interface ShapeFiles {
    /**
     * The triangles of a file, or of its part of that name with all it holds. Undefined while the file
     * loads and when it cannot be loaded; asking starts the loading.
     */
    meshesOf: (address: string, part: string | undefined) => readonly Base.IndexedMesh[] | undefined;
    /**
     * Waits until the file is loaded or has failed.
     */
    arrived: (address: string) => Promise<void>;
}

/**
 * What every collision check takes: how near counts and what may touch.
 * @beta
 */
export abstract class CollisionSharedDto {
    /**
     * Bodies nearer to each other than this are listed; 0 lists only what touches. It is in `unit`, or in the
     * poses' own lengths when none names one.
     * @default 0.01
     * @minimum 0
     * @maximum Infinity
     * @step 0.005
     * @lengthIn unit
     */
    distance?: number | undefined = 0.01;
    /**
     * The unit `distance` is given in. It is converted to the unit of the poses, and counts for nothing when
     * none of them names one.
     * @default metre
     */
    unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.metre;
    /**
     * What may touch, from `collisions.mayTouch`, such as a cutter and the part it mills. Links on one joint
     * and what is held need no entry.
     * @default undefined
     * @optional true
     */
    allowed?: AllowedContact[] | undefined;
}

/**
 * The poses to look for collisions in, for `collisions.check`.
 * @beta
 */
export class CheckCollisionsDto extends CollisionSharedDto {
    constructor(poses?: MechanismPose[], distance?: number, unit?: Base.unitOfLengthEnum, allowed?: AllowedContact[]) {
        super();
        if (poses !== undefined) { this.poses = poses; }
        if (distance !== undefined) { this.distance = distance; }
        if (unit !== undefined) { this.unit = unit; }
        if (allowed !== undefined) { this.allowed = allowed; }
    }
    /**
     * Everything in the scene at one moment: poses of mechanisms and cells, and obstacles. All are checked
     * against each other, except two bodies that both stand still on the ground.
     * @default undefined
     */
    poses!: MechanismPose[];
}

/**
 * The live poses to watch for collisions, for `collisions.live`.
 * @beta
 */
export class WatchCollisionsDto extends CollisionSharedDto {
    constructor(poses?: (MechanismPose | LiveValue<MechanismPose>)[], distance?: number, unit?: Base.unitOfLengthEnum, allowed?: AllowedContact[]) {
        super();
        if (poses !== undefined) { this.poses = poses; }
        if (distance !== undefined) { this.distance = distance; }
        if (unit !== undefined) { this.unit = unit; }
        if (allowed !== undefined) { this.allowed = allowed; }
    }
    /**
     * Everything in the scene: live mechanisms and cells, poses that stay, and obstacles. All are checked
     * against each other, except two bodies that both stand still on the ground.
     * @default undefined
     */
    poses!: (MechanismPose | LiveValue<MechanismPose>)[];
}

/**
 * The names of two things that may touch, for `collisions.mayTouch`.
 * @beta
 */
export class MayTouchDto {
    constructor(first?: string, second?: string) {
        if (first !== undefined) { this.first = first; }
        if (second !== undefined) { this.second = second; }
    }
    /**
     * A link, an add-on or a whole object of a cell, by its name as the report tells it: of two cutters the
     * second is `cutter (2)`.
     * @default undefined
     */
    first!: string;
    /**
     * What it may touch, by its name in the same way.
     * @default undefined
     */
    second!: string;
}

/**
 * Something that only stands in the way, for `collisions.obstacle`.
 * @beta
 */
export class ObstacleDto {
    constructor(name?: string, mesh?: Base.IndexedMesh) {
        if (name !== undefined) { this.name = name; }
        if (mesh !== undefined) { this.mesh = mesh; }
    }
    /**
     * What it is called in a warning.
     * @default obstacle
     */
    name?: string | undefined = "obstacle";
    /**
     * Its triangles, where it stands in the scene.
     * @default undefined
     */
    mesh!: Base.IndexedMesh;
}

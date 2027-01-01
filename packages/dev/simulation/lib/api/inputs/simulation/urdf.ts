import type { Base } from "@bitbybit-dev/base";
import { RobotSharedDto } from "./robots";

/**
 * The text of a URDF, for `robots.urdfInfo`.
 * @beta
 */
export class UrdfDto {
    constructor(urdf?: string) {
        if (urdf !== undefined) { this.urdf = urdf; }
    }
    /**
     * The URDF as text, its `robot` element and all in it. A xacro file has to be turned into one first.
     * @default undefined
     */
    urdf!: string;
}

/**
 * A robot described by a URDF, the file ROS and most robot tools use, for `robots.fromUrdf`.
 * @beta
 */
export class FromUrdfDto extends RobotSharedDto {
    constructor(urdf?: string, folder?: string, tip?: string, unit?: Base.unitOfLengthEnum, frame?: Base.Frame) {
        super();
        if (urdf !== undefined) { this.urdf = urdf; }
        if (folder !== undefined) { this.folder = folder; }
        if (tip !== undefined) { this.tip = tip; }
        if (unit !== undefined) { this.unit = unit; }
        if (frame !== undefined) { this.frame = frame; }
    }
    /**
     * The URDF as text, its `robot` element and all in it. A xacro file has to be turned into one first.
     * @default undefined
     */
    urdf!: string;
    /**
     * The web address of the folder with the robot's packages, in place of `package://` and before relative
     * paths. Left out, only full addresses are drawn, or the `collision` bodies.
     * @default undefined
     * @optional true
     */
    folder?: string | undefined;
    /**
     * The link whose frame is the tool point. Left out, it is the last link called `tool0`, `tcp` or `ee_link`,
     * or the only last link there is.
     * @default undefined
     * @optional true
     */
    tip?: string | undefined;
}

/**
 * What a URDF holds, before a robot is made of it.
 * @beta
 */
export interface UrdfInfo {
    /**
     * What the robot is called.
     */
    name: string;
    /**
     * The names of its links, in the order of the file.
     */
    links: string[];
    /**
     * The names of its joints, fixed ones included, in the order of the file.
     */
    joints: string[];
    /**
     * The mesh files its links are drawn from, as the file writes them: what has to be in the folder, and
     * those with a web address of their own, which `notes` names.
     */
    files: string[];
    /**
     * What is left out, in sentences, such as a mesh of a kind that is not read or outside the folder, a link
     * that is read only in part, or the own limits of a joint that follows another past them; and each mesh
     * that comes from elsewhere on the web.
     */
    notes: string[];
}

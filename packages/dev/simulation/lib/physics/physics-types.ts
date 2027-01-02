import type { Base, Clock } from "@bitbybit-dev/base";
import type { Simulation } from "../api/inputs/simulation-inputs";
import type { CellMoment, CellPiece, CellPieces } from "../cells/cell-types";
import type { LinkPlace, TreeStep, ValueMove } from "../kinematics/kinematics-types";
import type { ClosedMechanism, JointAxes, JointValueName, LengthUnit, OwnValue } from "../mechanisms/mechanism-types";

type Vec3 = Base.Vector3;

export interface HullPiece {
    readonly kind: "hull";
    readonly corners: readonly Base.Point3[];
}

export interface BoxPiece {
    readonly kind: "box";
    readonly center: Base.Point3;
    readonly sides: readonly [Vec3, Vec3, Vec3];
}

export interface RoundPiece {
    readonly kind: "cylinder" | "capsule";
    readonly ends: readonly [Base.Point3, Base.Point3];
    readonly radius: number;
}

export interface BallPiece {
    readonly kind: "ball";
    readonly center: Base.Point3;
    readonly radius: number;
}

export type RoundForm = RoundPiece | BallPiece;

export type PieceForm = HullPiece | BoxPiece | RoundForm;

export interface ContactPiece {
    readonly form: PieceForm;
    readonly mesh: Base.IndexedMesh;
}

export interface ShapeFacts {
    readonly pieces: readonly ContactPiece[];
    readonly weighed: Base.MassProperties;
}

export type ShapeSource = (shape: Simulation.LinkShape) => ShapeFacts | undefined;

export interface LinkWeight {
    readonly mass: number;
    readonly center: Base.Point3;
    readonly inertia: Base.InertiaTensor;
}

export interface LinkBody extends LinkWeight {
    readonly link: string;
    readonly isEstimated: boolean;
    readonly lacksWeight: boolean;
    readonly lacksTouch: boolean;
    readonly pieces: readonly ContactPiece[];
    readonly friction: number | undefined;
}

export interface CarryingJoint {
    readonly axes: JointAxes;
    readonly step: TreeStep;
}

export interface SceneNode {
    readonly piece: CellPiece;
    readonly link: number;
    readonly name: string;
    readonly parent: number | undefined;
    readonly relative: number | undefined;
    readonly joint: CarryingJoint | undefined;
    readonly body: LinkBody | undefined;
    readonly root: number;
}

export interface SceneUnit {
    readonly unit?: LengthUnit;
    readonly perMeter: number;
}

export interface GivenScene extends SceneUnit {
    readonly pieces: CellPieces;
    readonly isAlone: boolean;
}

export interface PhysicalScene extends GivenScene {
    readonly nodes: readonly SceneNode[];
    readonly nodeOf: ReadonlyMap<string, readonly number[]>;
    readonly groundOf: ReadonlyMap<string, number>;
}

export type PlacedPieces = ReadonlyMap<string, ClosedMechanism>;

export interface SceneValue {
    readonly object: string;
    readonly value: number;
}

export interface Motor extends SceneValue {
    readonly node: number;
    readonly kind: JointValueName;
    readonly force: number | undefined;
    readonly stiffness: number;
    readonly damping: number;
    readonly armature: number;
}

export interface DrivenValue extends SceneValue {
    readonly own: OwnValue;
    readonly node: number;
}

export interface DrivenPart {
    readonly node: number;
    readonly isTurn: boolean;
    readonly pace: number;
}

export interface Resistance {
    readonly pace: number;
    readonly damping: number;
    readonly friction: number;
}

export interface RotorPlace {
    readonly first: number;
    readonly along: readonly number[];
}

export interface ValueField extends SceneValue, ValueMove { }

export type NodePlaces = readonly LinkPlace[];

export type MjcfAttributes = Readonly<Record<string, string | number | readonly number[] | undefined>>;

export interface SceneFloor {
    readonly up: Vec3;
    readonly height: number;
}

export interface PhysicsAsked {
    readonly gravity: Vec3;
    readonly floor: SceneFloor | undefined;
}

export interface StartedScene extends PhysicsAsked {
    readonly scene: PhysicalScene;
    readonly places: NodePlaces;
    readonly treeValues: ReadonlyMap<string, readonly number[]>;
    readonly motors: readonly Motor[];
    readonly controls: readonly number[];
}

export interface PhysicsNames {
    readonly nodes: readonly string[];
    readonly joints: readonly (readonly string[])[];
    readonly motors: readonly string[];
}

export interface PhysicsModel {
    readonly text: string;
    readonly names: PhysicsNames;
}

export interface EngineHandle {
    readonly delete: () => void;
}

export interface EngineModel extends EngineHandle {
    readonly jnt_qposadr: ArrayLike<number>;
    readonly jnt_dofadr: ArrayLike<number>;
    readonly body_inertia: Float64Array;
    readonly body_iquat: Float64Array;
    readonly geom_bodyid: ArrayLike<number>;
    readonly geom_rbound: ArrayLike<number>;
}

export interface ContactDepth {
    readonly geom1: number;
    readonly geom2: number;
    readonly dist: number;
}

export interface EngineContact extends EngineHandle, ContactDepth { }

export type NodePair = readonly [number | undefined, number];

export interface EngineContacts extends EngineHandle {
    readonly size: () => number;
    readonly get: (at: number) => EngineContact | undefined;
}

export interface EngineData extends EngineHandle {
    readonly time: number;
    readonly qpos: Float64Array;
    readonly qvel: Float64Array;
    readonly ctrl: Float64Array;
    readonly actuator_force: Float64Array;
    readonly xfrc_applied: Float64Array;
    readonly qfrc_applied: Float64Array;
    readonly xpos: Float64Array;
    readonly xquat: Float64Array;
    readonly xipos: Float64Array;
    readonly contact: EngineContacts;
}

export interface EngineNumbers extends EngineHandle {
    readonly GetView: () => Float64Array;
}

export type EngineNumber = number | { readonly value: number };

export interface EngineModels {
    readonly from_xml_string: (text: string) => EngineModel;
}

export interface EngineModule {
    readonly MjModel: EngineModels;
    readonly MjData: new (model: EngineModel) => EngineData;
    readonly DoubleBuffer: new (count: number) => EngineNumbers;
    readonly mj_step: (model: EngineModel, data: EngineData) => void;
    readonly mj_forward: (model: EngineModel, data: EngineData) => void;
    readonly mj_kinematics: (model: EngineModel, data: EngineData) => void;
    readonly mj_resetDataKeyframe: (model: EngineModel, data: EngineData, key: number) => void;
    readonly mj_name2id: (model: EngineModel, type: number, name: string) => number;
    readonly mj_stateSize: (model: EngineModel, parts: number) => number;
    readonly mj_getState: (model: EngineModel, data: EngineData, state: EngineNumbers, parts: number) => void;
    readonly mj_setState: (model: EngineModel, data: EngineData, state: Float64Array, parts: number) => void;
    readonly mjtObj: Readonly<Record<"mjOBJ_BODY" | "mjOBJ_JOINT", EngineNumber>>;
    readonly mjtState: Readonly<Record<"mjSTATE_INTEGRATION", EngineNumber>>;
}

export interface SpinSpread {
    readonly momentum: Base.TransformMatrixes;
    readonly spin: Base.TransformMatrixes;
}

export interface LooseSpin {
    readonly first: number;
    readonly spread: SpinSpread;
    readonly turn: Base.Quaternion;
}

export interface EnginePush {
    readonly node: number;
    readonly force: Vec3;
}

export interface RanFacts {
    readonly ok: boolean;
    readonly seconds: number;
    readonly loads: readonly Simulation.MotorLoad[];
    readonly estimated: readonly string[];
    readonly lost: readonly string[];
    readonly inside: readonly string[];
}

export interface SaidLast {
    readonly loads: Simulation.MotorLoad[];
    readonly message: string;
}

export interface NodeForce {
    readonly center: Base.Point3;
    readonly force: Vec3;
    readonly moment: Vec3;
}

export interface MotorNeed {
    readonly force: number;
    readonly time: number;
}

export interface ScenePose {
    readonly placed: PlacedPieces;
    readonly places: NodePlaces;
}

export interface LoadsAsked {
    readonly motion: Simulation.MechanismMotion | Simulation.CellMotion | undefined;
    readonly gravity: Vec3;
    readonly cornerSeconds: number;
}

export interface PhysicsSetup {
    readonly given: GivenScene;
    readonly start: CellMoment;
    readonly motion: Simulation.MechanismMotion | Simulation.CellMotion | undefined;
    readonly pushes: readonly Simulation.PhysicsPush[];
    readonly asked: PhysicsAsked;
    readonly density: number;
}

export interface BuiltScene {
    readonly started: StartedScene;
    readonly model: PhysicsModel;
}

export type ScenePoseShown = Simulation.MechanismPose | Simulation.CellPose;

export type TouchingShapes = ReadonlyMap<string, Simulation.LinkShape | undefined>;

export interface LiveSetup extends PhysicsSetup {
    readonly clock: Clock;
    readonly showContact: boolean;
}

export interface ShownAt {
    readonly time: number;
    readonly pose: ScenePoseShown;
}

export interface PlayedRow {
    readonly time: number;
    readonly values: Float32Array | Float64Array;
    readonly forces: readonly number[];
}

export interface PlayedState {
    readonly time: number;
    readonly state: Float64Array;
}

export interface TimedPush {
    readonly node: number;
    readonly force: Vec3;
    readonly begins: number;
    readonly ends: number;
}

export interface MotorPath {
    readonly place: number;
    readonly speed: number;
    readonly pace: number;
}

export interface MotorTargets {
    readonly controls: readonly number[];
    readonly rotors: readonly number[];
}

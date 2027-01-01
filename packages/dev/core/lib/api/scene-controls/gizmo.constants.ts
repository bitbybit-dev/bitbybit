import type { Base } from "@bitbybit-dev/base";
import { WORLD_AXES } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import type { GizmoAxes, GizmoAxis, GizmoPlace } from "./gizmo-types";
import type { SceneGizmoGripKind } from "./scene-gizmo-types";

export const GIZMO_AXES: readonly GizmoAxis[] = [0, 1, 2];

export const SCENE_AXES: GizmoAxes = [WORLD_AXES.x, WORLD_AXES.y, WORLD_AXES.z];

export const NO_TURN: Base.Quaternion = [0, 0, 0, 1];

export const NO_PLACE: GizmoPlace = { from: [0, 0, 0], scale: 1, offset: [0, 0, 0] };

export const ALL_GRIPS: readonly SceneGizmoGripKind[] = ["arrows", "rings", "knob"];

export const GIZMO = {
    radius: 58, coarse: 1.35, arrowReach: 1.36, arrowStart: 0.24, restReach: 0.3, room: 9, roomCoarse: 17, knobRoom: 11, knobRoomCoarse: 26, awake: 0.35, insideDistance: -20, tapBuzz: 8,
    ringSteps: 72, hum: 0.4, smallest: 12, alongAxis: 0.999999999, leaning: 1e-4,
} as const;

export const GIZMO_FACING = { arrowGone: 0.97, arrowFull: 0.88, edgeOn: 0.22, behind: 0.2 } as const;

export const GIZMO_LOOK = {
    line: 1.4, lit: 2.2, alpha: 0.72, back: 0.1, others: 0.12, headLength: 11, headHalf: 4.2, glow: 9, glowAlpha: 0.35, guide: 7, guideAlpha: 0.4, start: 3.2, startAlpha: 0.5, rest: 0.6, gone: 0.02,
    softEnds: 0.5, softFrom: 0.2, notice: 26, noticeOrder: 14, stem: 1, stemAlpha: 0.45,
} as const;

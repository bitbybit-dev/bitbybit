import type { SpringFeel } from "./scene-spring-types";

export const SPRING_SUBSTEP = 0.008;
export const SPRING_TOLERANCE = 0.001;
export const SPRING_RESTING_SPEED = 20;

export const OPENING: SpringFeel = { stiffness: 190, damping: 0.82 };
export const HEATING: SpringFeel = { stiffness: 420, damping: 0.7 };
export const GRABBING: SpringFeel = { stiffness: 380, damping: 0.62 };
export const FOLLOWING: SpringFeel = { stiffness: 620, damping: 0.72 };
export const POPPING: SpringFeel = { stiffness: 520, damping: 0.42 };
export const GLOWING: SpringFeel = { stiffness: 240, damping: 0.8 };

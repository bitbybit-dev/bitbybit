export const TAP_PIXELS = 7;
export const TAP_MILLISECONDS = 500;
export const NUMBER_KEY = /^[\d.,+-]$/;
export const OUTSIDE = -9999;
export const HELD_EVENTS = ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mousemove", "mouseup"] as const;
export const LIFTING_EVENTS = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;

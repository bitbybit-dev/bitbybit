import type * as Inputs from "../../../inputs";
import {
    BACK_IN_OUT_FACTOR, BACK_OVERSHOOT, BOUNCE_FOURTH_HEIGHT, BOUNCE_FOURTH_MIDDLE, BOUNCE_SCALE, BOUNCE_SECOND_END, BOUNCE_SECOND_HEIGHT, BOUNCE_SECOND_MIDDLE,
    BOUNCE_SPAN, BOUNCE_THIRD_END, BOUNCE_THIRD_HEIGHT, BOUNCE_THIRD_MIDDLE, CUBIC_IN_OUT_SCALE, CUBIC_POWER, EASE_HALF, ELASTIC_IN_OUT_PERIOD_DIVISOR,
    ELASTIC_IN_OUT_PHASE, ELASTIC_IN_PHASE, ELASTIC_OUT_PHASE, ELASTIC_PERIOD_DIVISOR, EXPO_IN_OUT_SCALE, EXPO_SCALE, QUART_IN_OUT_SCALE, QUART_POWER,
    QUINT_IN_OUT_SCALE, QUINT_POWER,
} from "./easing.constants";

type EaseCurve = (x: number) => number;

const easeOutBounce = (x: number): number => {
    if (x < 1 / BOUNCE_SPAN) {
        return BOUNCE_SCALE * x * x;
    }
    if (x < BOUNCE_SECOND_END / BOUNCE_SPAN) {
        const shifted = x - BOUNCE_SECOND_MIDDLE / BOUNCE_SPAN;
        return BOUNCE_SCALE * shifted * shifted + BOUNCE_SECOND_HEIGHT;
    }
    if (x < BOUNCE_THIRD_END / BOUNCE_SPAN) {
        const shifted = x - BOUNCE_THIRD_MIDDLE / BOUNCE_SPAN;
        return BOUNCE_SCALE * shifted * shifted + BOUNCE_THIRD_HEIGHT;
    }
    const shifted = x - BOUNCE_FOURTH_MIDDLE / BOUNCE_SPAN;
    return BOUNCE_SCALE * shifted * shifted + BOUNCE_FOURTH_HEIGHT;
};

const BACK_LIFT = BACK_OVERSHOOT + 1;
const BACK_IN_OUT_OVERSHOOT = BACK_OVERSHOOT * BACK_IN_OUT_FACTOR;
const ELASTIC_TURN = (2 * Math.PI) / ELASTIC_PERIOD_DIVISOR;
const ELASTIC_IN_OUT_TURN = (2 * Math.PI) / ELASTIC_IN_OUT_PERIOD_DIVISOR;

const CURVES: Readonly<Record<Inputs.Math.easeEnum, EaseCurve>> = {
    easeInSine: (x) => 1 - Math.cos((x * Math.PI) / 2),
    easeOutSine: (x) => Math.sin((x * Math.PI) / 2),
    easeInOutSine: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
    easeInQuad: (x) => x * x,
    easeOutQuad: (x) => 1 - (1 - x) * (1 - x),
    easeInOutQuad: (x) => (x < EASE_HALF ? 2 * x * x : 1 - Math.pow(2 - 2 * x, 2) / 2),
    easeInCubic: (x) => x * x * x,
    easeOutCubic: (x) => 1 - Math.pow(1 - x, CUBIC_POWER),
    easeInOutCubic: (x) => (x < EASE_HALF ? CUBIC_IN_OUT_SCALE * x * x * x : 1 - Math.pow(2 - 2 * x, CUBIC_POWER) / 2),
    easeInQuart: (x) => x * x * x * x,
    easeOutQuart: (x) => 1 - Math.pow(1 - x, QUART_POWER),
    easeInOutQuart: (x) => (x < EASE_HALF ? QUART_IN_OUT_SCALE * x * x * x * x : 1 - Math.pow(2 - 2 * x, QUART_POWER) / 2),
    easeInQuint: (x) => x * x * x * x * x,
    easeOutQuint: (x) => 1 - Math.pow(1 - x, QUINT_POWER),
    easeInOutQuint: (x) => (x < EASE_HALF ? QUINT_IN_OUT_SCALE * x * x * x * x * x : 1 - Math.pow(2 - 2 * x, QUINT_POWER) / 2),
    easeInExpo: (x) => (x === 0 ? 0 : Math.pow(2, EXPO_SCALE * x - EXPO_SCALE)),
    easeOutExpo: (x) => (x === 1 ? 1 : 1 - Math.pow(2, -EXPO_SCALE * x)),
    easeInOutExpo: (x) => {
        if (x === 0) {
            return 0;
        }
        if (x === 1) {
            return 1;
        }
        return x < EASE_HALF ? Math.pow(2, EXPO_IN_OUT_SCALE * x - EXPO_SCALE) / 2 : (2 - Math.pow(2, -EXPO_IN_OUT_SCALE * x + EXPO_SCALE)) / 2;
    },
    easeInCirc: (x) => 1 - Math.sqrt(1 - x * x),
    easeOutCirc: (x) => Math.sqrt(1 - Math.pow(x - 1, 2)),
    easeInOutCirc: (x) => (x < EASE_HALF ? (1 - Math.sqrt(1 - Math.pow(2 * x, 2))) / 2 : (Math.sqrt(1 - Math.pow(2 - 2 * x, 2)) + 1) / 2),
    easeInBack: (x) => BACK_LIFT * x * x * x - BACK_OVERSHOOT * x * x,
    easeOutBack: (x) => 1 + BACK_LIFT * Math.pow(x - 1, CUBIC_POWER) + BACK_OVERSHOOT * Math.pow(x - 1, 2),
    easeInOutBack: (x) => (x < EASE_HALF
        ? (Math.pow(2 * x, 2) * ((BACK_IN_OUT_OVERSHOOT + 1) * 2 * x - BACK_IN_OUT_OVERSHOOT)) / 2
        : (Math.pow(2 * x - 2, 2) * ((BACK_IN_OUT_OVERSHOOT + 1) * (x * 2 - 2) + BACK_IN_OUT_OVERSHOOT) + 2) / 2),
    easeInElastic: (x) => {
        if (x === 0) {
            return 0;
        }
        if (x === 1) {
            return 1;
        }
        return -Math.pow(2, EXPO_SCALE * x - EXPO_SCALE) * Math.sin((x * EXPO_SCALE - ELASTIC_IN_PHASE) * ELASTIC_TURN);
    },
    easeOutElastic: (x) => {
        if (x === 0) {
            return 0;
        }
        if (x === 1) {
            return 1;
        }
        return Math.pow(2, -EXPO_SCALE * x) * Math.sin((x * EXPO_SCALE - ELASTIC_OUT_PHASE) * ELASTIC_TURN) + 1;
    },
    easeInOutElastic: (x) => {
        if (x === 0) {
            return 0;
        }
        if (x === 1) {
            return 1;
        }
        return x < EASE_HALF
            ? -(Math.pow(2, EXPO_IN_OUT_SCALE * x - EXPO_SCALE) * Math.sin((EXPO_IN_OUT_SCALE * x - ELASTIC_IN_OUT_PHASE) * ELASTIC_IN_OUT_TURN)) / 2
            : (Math.pow(2, -EXPO_IN_OUT_SCALE * x + EXPO_SCALE) * Math.sin((EXPO_IN_OUT_SCALE * x - ELASTIC_IN_OUT_PHASE) * ELASTIC_IN_OUT_TURN)) / 2 + 1;
    },
    easeInBounce: (x) => 1 - easeOutBounce(1 - x),
    easeOutBounce,
    easeInOutBounce: (x) => (x < EASE_HALF ? (1 - easeOutBounce(1 - 2 * x)) / 2 : (1 + easeOutBounce(2 * x - 1)) / 2),
};

export const isEaseCurve = (name: unknown): name is Inputs.Math.easeEnum => typeof name === "string" && Object.prototype.hasOwnProperty.call(CURVES, name);

export const eased = (curve: Inputs.Math.easeEnum, x: number): number => CURVES[curve](x);

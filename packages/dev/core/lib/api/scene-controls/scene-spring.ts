import type { SpringFeel } from "./scene-spring-types";
import { SPRING_RESTING_SPEED, SPRING_SUBSTEP, SPRING_TOLERANCE } from "./scene-spring.constants";

export class SceneSpring {
    value: number;
    target: number;
    speed = 0;

    constructor(start: number, private readonly feel: SpringFeel) {
        this.value = start;
        this.target = start;
    }

    get resting(): boolean {
        return this.value === this.target && this.speed === 0;
    }

    jump(value: number): void {
        this.value = value;
        this.target = value;
        this.speed = 0;
    }

    step(seconds: number, liveliness: number, tolerance: number = SPRING_TOLERANCE): number {
        if (this.resting || !(seconds > 0)) {
            return this.value;
        }
        const { stiffness, damping } = this.feel;
        const settled = damping + Math.max(0, 1 - damping) * (1 - liveliness);
        const drag = 2 * Math.sqrt(stiffness) * settled;
        const count = Math.ceil(seconds / SPRING_SUBSTEP);
        const share = seconds / count;
        for (let index = 0; index < count; index++) {
            this.speed += (stiffness * (this.target - this.value) - drag * this.speed) * share;
            this.value += this.speed * share;
        }
        if (Math.abs(this.target - this.value) < tolerance && Math.abs(this.speed) < tolerance * SPRING_RESTING_SPEED) {
            this.jump(this.target);
        }
        return this.value;
    }
}

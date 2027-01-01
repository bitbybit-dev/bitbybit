import type { Base } from "@bitbybit-dev/base";
import { unitOf } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/frame-axes";
import { angleOfCosine, interpolated, smoothstep } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/scalars";
import { add3, between3, dot3, length3, scale3, subtract3 } from "@bitbybit-dev/base/lib/api/services/helpers/geometry/vectors";
import { LEAST_ANGLE } from "./camera-flight.constants";
import type { SceneCameraPlace } from "./scene-controls-types";

function turned(from: Base.Vector3, to: Base.Vector3, share: number): Base.Vector3 {
    const angle = angleOfCosine(dot3(from, to));
    const sine = Math.sin(angle);
    if (sine < LEAST_ANGLE) {
        return unitOf(between3(from, to, share)) ?? from;
    }
    return add3(scale3(from, Math.sin((1 - share) * angle) / sine), scale3(to, Math.sin(share * angle) / sine));
}

export function placeBetween(from: SceneCameraPlace, to: SceneCameraPlace, share: number): SceneCameraPlace {
    const start = subtract3(from.eye, from.target);
    const end = subtract3(to.eye, to.target);
    const startWay = unitOf(start);
    const endWay = unitOf(end);
    const target = between3(from.target, to.target, share);
    if (!startWay || !endWay) {
        return { target, eye: between3(from.eye, to.eye, share) };
    }
    const distance = Math.exp(interpolated(Math.log(length3(start)), Math.log(length3(end)), share));
    return { target, eye: add3(target, scale3(turned(startWay, endWay, share), distance)) };
}

export class CameraFlight {
    private from: SceneCameraPlace | undefined;
    private to: SceneCameraPlace | undefined;
    private seconds = 0;
    private passed = 0;

    get flying(): boolean { return this.to !== undefined; }

    start(from: SceneCameraPlace, to: SceneCameraPlace, seconds: number): void {
        this.from = from;
        this.to = to;
        this.seconds = seconds;
        this.passed = 0;
    }

    stop(): void {
        this.to = undefined;
    }

    step(seconds: number): SceneCameraPlace | undefined {
        const { from, to } = this;
        if (!from || !to) {
            return undefined;
        }
        this.passed += seconds;
        if (!(this.passed < this.seconds)) {
            this.stop();
            return to;
        }
        return placeBetween(from, to, smoothstep(smoothstep(this.passed / this.seconds)));
    }
}

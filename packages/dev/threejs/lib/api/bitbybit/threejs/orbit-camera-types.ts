export interface OrbitSensitivity {
    readonly orbitSensitivity: number;
    readonly distanceSensitivity: number;
    readonly panSensitivity: number;
}

export type ScreenPlace = Pick<DOMPointReadOnly, "x" | "y">;

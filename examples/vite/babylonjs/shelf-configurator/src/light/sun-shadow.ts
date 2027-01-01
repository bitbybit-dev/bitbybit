import type { ShadowGenerator } from "@babylonjs/core";
import type { Point } from "../shelf/shelf-types";

export const SUN_SHADOW = `
const int SEARCHES = 12;
const int TAPS = 20;
const float SUN_SPREAD = 0.028;
const float SHARPEST_BLUR = 0.2;
const float FARTHEST_BLUR = 5.0;
const float STEEPEST = 4.0;
const float NOTHING_THERE = 0.9999;
const float OFF_SURFACE_OF_SHADOW = 0.5;
float vogelTurn(int index, float turn) { return float(index) * 2.39996323 + turn; }
vec2 vogel(int index, int count, float turn, float gathering) {
    float angle = vogelTurn(index, turn);
    return pow((float(index) + 0.5) / float(count), gathering) * vec2(cos(angle), sin(angle));
}
float acrossNeighbours(float value) {
    vec2 side = mod(floor(gl_FragCoord.xy), 2.0) * 2.0 - 1.0;
    value -= 0.5 * dFdx(value) * side.x;
    return value - 0.5 * dFdy(value) * side.y;
}
float sunShadow(vec4 fromLight, highp sampler2D depths, highp sampler2DShadow shadows, vec3 perCentimetre) {
    vec3 at = (0.5 * fromLight.xyz / fromLight.w + 0.5) / perCentimetre;
    vec2 inside = abs(fromLight.xy / fromLight.w);
    vec3 right = dFdx(at);
    vec3 up = dFdy(at);
    float area = right.x * up.y - right.y * up.x;
    vec2 slope = abs(area) < 1e-9 ? vec2(0.0) : vec2(up.y * right.z - right.y * up.z, right.x * up.z - up.x * right.z) / area;
    slope *= min(1.0, STEEPEST / max(length(slope), 1e-4));
    at += normalize(vec3(slope, -1.0)) * OFF_SURFACE_OF_SHADOW;
    vec2 cell = floor(gl_FragCoord.xy * 0.5);
    float turn = 6.2831853 * fract(52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715))));
    ivec2 corner = ivec2(gl_FragCoord.xy) & 1;
    int neighbour = corner.x + 2 * corner.y;
    float found = 0.0;
    float total = 0.0;
    for (int index = 0; index < SEARCHES; index++) {
        vec2 aside = vogel(index * 4 + neighbour, SEARCHES * 4, turn, 1.0) * FARTHEST_BLUR;
        float depth = textureLod(depths, (at.xy + aside) * perCentimetre.xy, 0.0).r;
        float gap = at.z + dot(slope, aside) - depth / perCentimetre.z;
        if (depth < NOTHING_THERE && gap > 0.0 && gap * SUN_SPREAD + SHARPEST_BLUR > length(aside)) {
            found += 1.0;
            total += gap;
        }
    }
    found = acrossNeighbours(found);
    total = acrossNeighbours(total);
    float radius = clamp(found > 0.01 ? total / found * SUN_SPREAD : 0.0, SHARPEST_BLUR, FARTHEST_BLUR);
    float lit = 0.0;
    for (int index = 0; index < TAPS; index++) {
        vec2 aside = vogel(index * 4 + neighbour, TAPS * 4, turn, 0.5) * radius;
        vec3 there = vec3(at.xy + aside, at.z + dot(slope, aside)) * perCentimetre;
        lit += textureLod(shadows, vec3(there.xy, min(there.z, NOTHING_THERE)), 0.0);
    }
    return max(inside.x, inside.y) > 0.995 ? 1.0 : clamp(acrossNeighbours(lit / float(TAPS)), 0.0, 1.0);
}
`;

export const SUN_SHADOW_CALL = "!computeShadowWithPCSS\\w*\\(vPositionFromLight0,vDepthMetric0,depthTexture0,shadowTexture0,[^)]*\\);";

export function shadowScaleOf(shadows: ShadowGenerator): Point {
    const { m } = shadows.getTransformMatrix();
    const along = (column: number): number => 0.5 * Math.hypot(m[column] ?? 0, m[column + 4] ?? 0, m[column + 8] ?? 0);
    return [along(0), along(1), along(2)];
}

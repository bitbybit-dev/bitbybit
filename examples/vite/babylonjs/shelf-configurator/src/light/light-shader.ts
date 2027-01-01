import { SUN_WINDOW } from "./sun-window";

export const MOST_LAMPS = 48;

export const LIGHT_SHADER = /* glsl */ `
precision highp float;
precision highp int;
uniform highp sampler2D texels;
uniform highp sampler2D boxes;
uniform highp sampler2D before;
uniform float boxCount;
uniform float frame;
uniform float keep;
uniform vec4 opening;
uniform vec4 sunFrame;
uniform highp sampler2D sunWindow;
uniform vec3 sky;
uniform vec3 garden;
uniform vec3 sun;
uniform vec3 toSun;
uniform vec3 lampColour;
uniform float lampCount;
uniform vec4 lamps[${MOST_LAMPS}];

const float PI = 3.14159265;
const float FAR = 1e9;
const float OFF_SURFACE = 0.08;
const float OFF_EDGE = 0.12;

uint scrambled(uint seed) {
    uint state = seed * 747796405u + 2891336453u;
    uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
    return (word >> 22u) ^ word;
}

float random(int dimension) {
    uvec2 texel = uvec2(gl_FragCoord.xy);
    uint seed = scrambled(texel.x + 4096u * texel.y + 16777216u * uint(dimension));
    return fract(float(seed >> 8u) / 16777216.0 + frame * pow(1.0850702454914508, -float(dimension + 1)));
}

vec3 rowOf(int box, int row) {
    return texelFetch(boxes, ivec2(box, row), 0).xyz;
}

bool blocked(vec3 from, vec3 way, float reach) {
    vec3 inverse = 1.0 / way;
    for (int box = 1; box < int(boxCount); box++) {
        vec3 middle = (rowOf(box, 0) - from) * inverse;
        vec3 halves = abs(inverse) * rowOf(box, 1);
        vec3 entries = middle - halves;
        vec3 exits = middle + halves;
        float entry = max(max(entries.x, entries.y), entries.z);
        float leave = min(min(exits.x, exits.y), exits.z);
        if (entry < leave && leave > 0.0 && entry < reach) {
            return true;
        }
    }
    return false;
}

float firstHit(vec3 from, vec3 way, out int hit, out vec3 normal) {
    vec3 inverse = 1.0 / way;
    vec3 walls = (rowOf(0, 0) - from) * inverse + abs(inverse) * rowOf(0, 1);
    float nearest = min(min(walls.x, walls.y), walls.z);
    hit = 0;
    normal = -sign(way) * (1.0 - step(vec3(nearest * 1.00001), walls));
    for (int box = 1; box < int(boxCount); box++) {
        vec3 middle = (rowOf(box, 0) - from) * inverse;
        vec3 halves = abs(inverse) * rowOf(box, 1);
        vec3 entries = middle - halves;
        vec3 exits = middle + halves;
        float entry = max(max(entries.x, entries.y), entries.z);
        float leave = min(min(exits.x, exits.y), exits.z);
        if (entry < leave && entry > 0.0 && entry < nearest) {
            nearest = entry;
            hit = box;
            normal = -sign(way) * step(entries.yzx, entries.xyz) * step(entries.zxy, entries.xyz);
        }
    }
    return nearest;
}

${SUN_WINDOW}
bool throughWindow(vec3 from, vec3 way, out float reach) {
    float wall = rowOf(0, 0).x - rowOf(0, 1).x;
    reach = (wall - from.x) / way.x;
    vec3 at = from + way * reach;
    return way.x < 0.0 && at.y > opening.x && at.y < opening.y && at.z > opening.z && at.z < opening.w;
}

vec3 skyTowards(vec3 way) {
    return mix(garden, sky, smoothstep(-0.05, 0.25, way.y));
}

vec3 fromWindow(vec3 point, vec3 normal) {
    vec3 target = vec3(rowOf(0, 0).x - rowOf(0, 1).x, mix(opening.x, opening.y, random(0)), mix(opening.z, opening.w, random(1)));
    vec3 way = target - point;
    float reach = length(way);
    way /= reach;
    float facing = max(dot(normal, way), 0.0) * max(-way.x, 0.0);
    if (facing <= 0.0 || blocked(point, way, reach)) {
        return vec3(0.0);
    }
    float area = (opening.y - opening.x) * (opening.w - opening.z);
    return skyTowards(way) * facing * area / (PI * max(reach * reach, 900.0));
}

vec3 fromLamps(vec3 point, vec3 normal) {
    float total = 0.0;
    float chance = random(2);
    float along = random(3) * 2.0 - 1.0;
    vec3 chosen = vec3(0.0);
    for (int lamp = 0; lamp < int(lampCount); lamp++) {
        vec3 way = lamps[lamp].xyz + vec3(along * lamps[lamp].w, 0.0, 0.0) - point;
        float square = dot(way, way);
        vec3 towards = way / sqrt(square);
        float weight = max(dot(normal, towards), 0.0) * smoothstep(-0.25, 0.8, towards.y) * 2.0 * lamps[lamp].w / max(square, 16.0);
        total += weight;
        float share = weight / max(total, 1e-9);
        if (chance < share) {
            chosen = way;
            chance /= share;
        } else {
            chance = (chance - share) / max(1.0 - share, 1e-9);
        }
    }
    float reach = length(chosen);
    if (total <= 0.0 || reach <= 0.0 || blocked(point, chosen / reach, reach - 0.5)) {
        return vec3(0.0);
    }
    return lampColour * total;
}

vec3 storedLight(int box, vec3 normal, vec3 point) {
    int axis = abs(normal.x) > 0.5 ? 0 : (abs(normal.y) > 0.5 ? 1 : 2);
    int face = axis * 2 + (normal[axis] > 0.0 ? 0 : 1);
    vec4 rect = texelFetch(boxes, ivec2(box, 3 + face), 0);
    vec3 share = clamp((point - rowOf(box, 0)) / rowOf(box, 1) * 0.5 + 0.5, 0.0, 1.0);
    return rect.z > 0.0 ? texture2D(before, rect.xy + vec2(share[(axis + 1) % 3], share[(axis + 2) % 3]) * rect.zw).rgb : vec3(0.0);
}

vec3 fromSurroundings(vec3 point, vec3 normal) {
    float turn = 2.0 * PI * random(4);
    float height = random(5) * 2.0 - 1.0;
    vec3 way = normalize(normal * 1.0005 + vec3(sqrt(1.0 - height * height) * vec2(cos(turn), sin(turn)), height));
    way += vec3(1e-5);
    float ignored;
    int hit;
    vec3 facing;
    float reach = firstHit(point, way, hit, facing);
    if (hit == 0 && throughWindow(point, way, ignored)) {
        return vec3(0.0);
    }
    vec3 at = point + way * reach;
    vec3 light = storedLight(hit, facing, at);
    float sunny = dot(facing, toSun);
    float toWindow;
    if (sunny > 0.0 && dot(sun, sun) > 0.0 && throughWindow(at, toSun, toWindow) && !blocked(at + facing * OFF_SURFACE, toSun, toWindow)) {
        light += sun * sunny * sunThroughWindow(at, sunWindow, toSun, rowOf(0, 0).x - rowOf(0, 1).x, sunFrame);
    }
    return rowOf(hit, 2) * light;
}

vec3 outOfBoxes(vec3 point, int own, int first, int second) {
    for (int box = 1; box < int(boxCount); box++) {
        vec3 inside = point - rowOf(box, 0);
        vec3 halves = rowOf(box, 1);
        vec3 depth = halves - abs(inside);
        if (box != own && min(min(depth.x, depth.y), depth.z) > 0.0) {
            int axis = depth[first] < depth[second] ? first : second;
            point[axis] += (depth[axis] + OFF_EDGE) * (inside[axis] < 0.0 ? -1.0 : 1.0);
        }
    }
    return point;
}

void main(void) {
    ivec2 texel = ivec2(gl_FragCoord.xy);
    vec4 known = texelFetch(before, texel, 0);
    vec4 place = texelFetch(texels, texel, 0);
    int box = place.z < 0.0 ? -1 : int(texelFetch(boxes, ivec2(int(place.z), 9), 0).x);
    if (box < 0) {
        gl_FragColor = vec4(known.rgb, 0.0);
        return;
    }
    int face = int(place.w);
    int axis = face / 2;
    int first = (axis + 1) % 3;
    int second = (axis + 2) % 3;
    vec3 normal = vec3(0.0);
    normal[axis] = face % 2 == 0 ? 1.0 : -1.0;
    vec3 halves = rowOf(box, 1);
    vec3 point = rowOf(box, 0);
    point[axis] += normal[axis] * (box == 0 ? -halves[axis] : halves[axis]);
    point[first] += (place.x * 2.0 - 1.0) * max(halves[first] - OFF_EDGE, 0.0);
    point[second] += (place.y * 2.0 - 1.0) * max(halves[second] - OFF_EDGE, 0.0);
    if (axis == 0 && texelFetch(boxes, ivec2(box, 2), 0).w > 0.5) {
        point.x = rowOf(box, 0).x;
        point.z = rowOf(box, 0).z - halves.z - OFF_EDGE;
    }
    point = outOfBoxes(point + normal * OFF_SURFACE, box, first, second);

    vec3 light = fromWindow(point, normal) + fromSurroundings(point, normal);
    if (lampCount > 0.0 && dot(lampColour, lampColour) > 0.0) {
        light += fromLamps(point, normal);
    }
    float age = min(known.a, keep);
    gl_FragColor = vec4(mix(known.rgb, light, 1.0 / (age + 1.0)), age + 1.0);
}
`;

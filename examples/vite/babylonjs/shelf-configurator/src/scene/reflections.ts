import { Effect, Mesh, ReflectionProbe, RenderTargetTexture, ShaderMaterial, Vector3, Vector4, VertexBuffer, VertexData } from "@babylonjs/core";
import type { BaseTexture, Scene } from "@babylonjs/core";
import { FACES, axisOf, inFace } from "../light/light-atlas";
import type { LightAtlas } from "../light/light-atlas";
import { LIGHT_PLACE } from "../light/light-plugin";
import type { LightBox, Mood, WindowOpening } from "../light/light-types";
import type { RoomLight } from "../light/room-light";
import type { Point } from "../shelf/shelf-types";

const PROBE_SIZE = 256;
const PROBE_HEIGHT = 120;
const BLUR_BY_ROUGHNESS = 0.85;
const PROBE_FROM_WALL = 250;

Effect.ShadersStore["mirrorRoomVertexShader"] = `
attribute vec3 position; attribute vec3 tint; attribute vec2 ${LIGHT_PLACE};
uniform mat4 viewProjection; varying vec3 vTint; varying vec2 vPlace; varying vec3 vAt;
void main(void) { vTint = tint; vPlace = ${LIGHT_PLACE}; vAt = position; gl_Position = viewProjection * vec4(position, 1.0); }`;
Effect.ShadersStore["mirrorRoomFragmentShader"] = `
precision highp float; varying vec3 vTint; varying vec2 vPlace; varying vec3 vAt;
uniform sampler2D roomLight; uniform vec4 opening; uniform float wall; uniform vec3 sky; uniform vec3 garden;
void main(void) {
    bool open = abs(vAt.x - wall) < 0.5 && vAt.y > opening.x && vAt.y < opening.y && vAt.z > opening.z && vAt.z < opening.w;
    vec3 light = open ? mix(garden, sky, smoothstep(opening.x, opening.y, vAt.y)) : vTint * texture2D(roomLight, vPlace).rgb;
    gl_FragColor = vec4(min(light, vec3(12.0)), 1.0);
}`;

export class Reflections {
    private readonly probe: ReflectionProbe;
    private readonly mirror: Mesh;
    private readonly material: ShaderMaterial;
    private readonly atlas: LightAtlas;
    private readonly room: LightBox;

    constructor(scene: Scene, atlas: LightAtlas, room: LightBox, { low, high, near, far }: WindowOpening) {
        this.atlas = atlas;
        this.room = room;
        this.probe = new ReflectionProbe("room", PROBE_SIZE, scene, true, true);
        this.probe.position = new Vector3(room.center[0], PROBE_HEIGHT, -PROBE_FROM_WALL);
        const { cubeTexture } = this.probe;
        cubeTexture.boundingBoxSize = new Vector3(...room.size);
        cubeTexture.boundingBoxPosition = new Vector3(...room.center);
        cubeTexture.lodGenerationScale = BLUR_BY_ROUGHNESS;
        cubeTexture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
        this.material = new ShaderMaterial("mirror room", scene, "mirrorRoom", {
            attributes: ["position", "tint", LIGHT_PLACE], uniforms: ["viewProjection", "opening", "wall", "sky", "garden"], samplers: ["roomLight"],
        });
        this.material.backFaceCulling = false;
        this.material.setVector4("opening", new Vector4(low, high, near, far));
        this.material.setFloat("wall", room.center[0] - room.size[0] / 2);
        this.mirror = new Mesh("mirror room", scene);
        this.mirror.material = this.material;
        this.mirror.layerMask = 0;
        this.mirror.isPickable = false;
        this.probe.renderList?.push(this.mirror);
    }

    get texture(): BaseTexture {
        return this.probe.cubeTexture;
    }

    follow(light: RoomLight, { sky, garden }: Mood): void {
        this.material.setTexture("roomLight", light.texture);
        this.material.setVector3("sky", new Vector3(...sky));
        this.material.setVector3("garden", new Vector3(...garden));
        this.probe.cubeTexture.resetRefreshCounter();
    }

    setObjects(boxes: readonly LightBox[]): void {
        const [positions, tints, places, indices]: number[][] = [[], [], [], []];
        for (const box of boxes) {
            for (const face of FACES.filter((each) => this.atlas.rectOf(box.slot, each))) {
                const axis = axisOf(face);
                const [first, second] = inFace(axis);
                const outwards = (face % 2 === 0 ? 1 : -1) * (box === this.room ? -1 : 1);
                const start = (positions?.length ?? 0) / 3;
                for (const [along, across] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
                    const point: Point = [...box.center];
                    point[axis] = (point[axis] ?? 0) + outwards * (box.size[axis] ?? 0) / 2;
                    point[first] = (point[first] ?? 0) + along * (box.size[first] ?? 0) / 2;
                    point[second] = (point[second] ?? 0) + across * (box.size[second] ?? 0) / 2;
                    positions?.push(...point);
                    tints?.push(...box.colour);
                    places?.push(...this.atlas.place(box, face, point));
                }
                indices?.push(start, start + 1, start + 2, start, start + 2, start + 3);
            }
        }
        const data = new VertexData();
        data.positions = positions ?? [];
        data.indices = indices ?? [];
        data.applyToMesh(this.mirror, true);
        const put = (values: number[] | undefined, kind: string, stride: number): void => {
            this.mirror.setVerticesBuffer(new VertexBuffer(this.mirror.getEngine(), new Float32Array(values ?? []), kind, { updatable: false, stride }));
        };
        put(tints, "tint", 3);
        put(places, LIGHT_PLACE, 2);
        this.mirror.alwaysSelectAsActiveMesh = true;
    }
}

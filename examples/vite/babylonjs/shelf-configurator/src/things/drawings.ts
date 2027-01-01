import { DynamicTexture } from "@babylonjs/core";
import type { Scene } from "@babylonjs/core";
import { chanceOf } from "./chance";
import { ARTWORKS, COVERS } from "./things-plan";

const SPINE = { width: 80, height: 640 };
const COLUMNS = 24;
export const SPINE_ROWS = COVERS / COLUMNS;
export const SPINE_COLUMNS = COLUMNS;

const CLOTHS: readonly (readonly [cloth: string, foil: string])[] = [
    ["#d9cfbd", "#3a332a"], ["#b5573a", "#f0dcc0"], ["#2f4438", "#d9c38a"], ["#23334a", "#d8cdb4"], ["#8d8676", "#f4efe3"], ["#2b2a29", "#c9a45c"], ["#c29a52", "#2b2620"], ["#e6e0d3", "#a2402a"],
];
const TITLES = ["Curves", "Joinery", "On Boundaries", "The Fillet", "Surface", "Timber", "Light", "Topology", "Loft & Sweep", "Shells", "Proportion", "The Edge", "Grain", "Solid", "Tolerance", "Order", "Chamfer", "Volume", "Lines", "Bit by Bit", "The Plane", "Arcs", "Rooms", "Parameter"];
const FACES = ["600 34px Georgia, serif", "500 32px 'Helvetica Neue', Arial, sans-serif", "italic 500 36px Georgia, serif", "700 28px 'Helvetica Neue', Arial, sans-serif"];

export function spines(scene: Scene): DynamicTexture {
    const texture = new DynamicTexture("spines", { width: SPINE.width * COLUMNS, height: SPINE.height * SPINE_ROWS }, scene, true);
    const pen = texture.getContext() as CanvasRenderingContext2D;
    for (let cover = 0; cover < COVERS; cover++) {
        const chance = chanceOf(`cover ${cover}`);
        const [cloth, foil] = CLOTHS[Math.floor(cover / 6) % CLOTHS.length] ?? ["#888", "#fff"];
        pen.save();
        pen.translate((cover % COLUMNS) * SPINE.width, Math.floor(cover / COLUMNS) * SPINE.height);
        pen.beginPath();
        pen.rect(0, 0, SPINE.width, SPINE.height);
        pen.clip();
        pen.fillStyle = cloth;
        pen.fillRect(0, 0, SPINE.width, SPINE.height);
        for (let thread = 0; thread < 900; thread++) {
            pen.fillStyle = `rgba(${thread % 2 ? "255,255,255" : "0,0,0"},0.035)`;
            pen.fillRect(chance(0, SPINE.width), chance(0, SPINE.height), chance(1, 12), 1);
        }
        pen.fillStyle = foil;
        pen.strokeStyle = foil;
        const style = cover % 4;
        if (style === 0) {
            for (const band of [46, 54, SPINE.height - 58, SPINE.height - 50]) {
                pen.fillRect(0, band, SPINE.width, 2.5);
            }
        } else if (style === 1) {
            pen.fillRect(0, 70, SPINE.width, 110);
            pen.fillRect(SPINE.width / 2 - 9, SPINE.height - 80, 18, 18);
        } else if (style === 3) {
            pen.beginPath();
            pen.arc(SPINE.width / 2, 74, 12, 0, 2 * Math.PI);
            pen.fill();
        }
        pen.translate(SPINE.width / 2, style === 1 ? 210 : 120);
        pen.rotate(Math.PI / 2);
        pen.font = FACES[style] ?? FACES[0] ?? "";
        pen.textBaseline = "middle";
        pen.fillText((TITLES[(cover * 7 + style) % TITLES.length] ?? "").toUpperCase().slice(0, style === 2 ? 0 : undefined) || (TITLES[(cover * 7 + style) % TITLES.length] ?? ""), 0, 2);
        pen.restore();
    }
    texture.update();
    texture.anisotropicFilteringLevel = 16;
    return texture;
}

const ART = { width: 480, height: 640 };

export function prints(scene: Scene): DynamicTexture {
    const texture = new DynamicTexture("prints", { width: ART.width * ARTWORKS, height: ART.height }, scene, true);
    const pen = texture.getContext() as CanvasRenderingContext2D;
    const paper = ["#efe8da", "#ece4d4", "#e9e2d6", "#f0eadf"];
    const painters = [hills, arches, contours, moons];
    painters.forEach((paint, index) => {
        pen.save();
        pen.translate(index * ART.width, 0);
        pen.beginPath();
        pen.rect(0, 0, ART.width, ART.height);
        pen.clip();
        pen.fillStyle = paper[index] ?? "#eee";
        pen.fillRect(0, 0, ART.width, ART.height);
        paint(pen);
        pen.restore();
    });
    texture.update();
    texture.anisotropicFilteringLevel = 16;
    return texture;
}

function disc(pen: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string): void {
    pen.fillStyle = colour;
    pen.beginPath();
    pen.arc(x, y, radius, 0, 2 * Math.PI);
    pen.fill();
}

function hills(pen: CanvasRenderingContext2D): void {
    disc(pen, 300, 215, 78, "#c4582f");
    const tones = ["#d8b98a", "#a98a5d", "#5d6b52", "#2c3b34"];
    tones.forEach((tone, index) => {
        pen.fillStyle = tone;
        pen.beginPath();
        pen.moveTo(60, 560);
        for (let x = 60; x <= 420; x += 6) {
            pen.lineTo(x, 300 + index * 62 - 46 * Math.sin(x / (70 + index * 22) + index * 1.7));
        }
        pen.lineTo(420, 560);
        pen.fill();
    });
}

function arches(pen: CanvasRenderingContext2D): void {
    const tones = ["#23334a", "#b5573a", "#d9b67c", "#efe6d2", "#2f4438"];
    tones.forEach((tone, index) => {
        const radius = 165 - index * 32;
        pen.fillStyle = tone;
        pen.beginPath();
        pen.arc(240, 300, radius, Math.PI, 0);
        pen.lineTo(240 + radius, 540);
        pen.lineTo(240 - radius, 540);
        pen.fill();
    });
}

function contours(pen: CanvasRenderingContext2D): void {
    pen.strokeStyle = "#2b2a29";
    pen.lineWidth = 2;
    for (let line = 0; line < 26; line++) {
        pen.beginPath();
        for (let turn = 0; turn <= 2 * Math.PI + 0.05; turn += 0.05) {
            const radius = (10 + line * 6.6) * (1 + 0.16 * Math.sin(3 * turn + line * 0.09) + 0.09 * Math.cos(5 * turn - line * 0.14));
            pen.lineTo(240 + radius * Math.cos(turn), 315 + radius * 1.15 * Math.sin(turn));
        }
        pen.stroke();
    }
}

function moons(pen: CanvasRenderingContext2D): void {
    for (let phase = 0; phase < 5; phase++) {
        disc(pen, 240, 110 + phase * 105, 42, "#2b2a29");
        disc(pen, 240 + (phase - 2) * 24, 110 + phase * 105, 42.5, "#e7dcc6");
    }
}

import * as Inputs from "../inputs";
import type * as Models from "../models";
import type { MathBitByBit, Vector } from "@bitbybit-dev/base";
import { GlobalCDNProvider, InputError, isRecord, resolveDto } from "@bitbybit-dev/base";
import type * as Resolved from "../resolved-inputs";
import type { ShapeWithAppearance } from "../draw-appearance";
import type { LookMaterialPresetInfo } from "./look-types";
import type { LookMaterialPresetRow } from "./look-presets-types";
import { LOOK_MATERIAL_PRESETS } from "./look-presets.constants";
import { LOOK_PRESET_FILES, LOOK_PRESET_HOME } from "./look.constants";

const PRESET_ROWS: ReadonlyMap<string, LookMaterialPresetRow> = new Map(Object.entries(LOOK_MATERIAL_PRESETS));

/**
 * Looks for shapes: the material presets of the texture library, and shapes dressed in a look so
 * they draw with it. A look is how faces are drawn: a color, a metalness, a roughness and the images
 * laid on them, one copy of the images covering a size in model units.
 *
 * Draw a dressed shape with `draw.drawAnyAsync`; `occt.design.build` gives each part the look its
 * design document says.
 * @beta
 */
export class Look {

    constructor(private readonly math: MathBitByBit, private readonly vector: Vector) { }

    /**
     * Makes a look of a material preset of the texture library, its images laid at their real size.
     *
     * The look is white, fully metallic and fully rough, so the images decide color, metalness and
     * roughness. Each image is named by its library address and SHA-256; the size is converted from
     * millimetres to `unit` and multiplied by `scale`.
     * @param inputs - The preset, the unit of length the model is in, a scale and a rotation
     * @returns A look with the preset's images
     * @group presets
     * @shortname material preset
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const oak = bitbybit.draw.look.materialPreset({ preset: Bit.Inputs.Draw.Look.materialPresetEnum.oak, unit: Bit.Inputs.Base.unitOfLengthEnum.millimetre });
     * const board = await bitbybit.occt.shapes.solid.createBox({ width: 600, height: 20, length: 200, center: [0, 0, 0] });
     * await bitbybit.draw.drawAnyAsync({ entity: bitbybit.draw.look.applyToShape({ shape: board, look: oak }) });
     * ```
     */
    materialPreset(inputs: Inputs.Draw.Look.MaterialPresetDto): Models.OCCT.DesignBuiltAppearance {
        const resolved = resolveDto(Inputs.Draw.Look.MaterialPresetDto, inputs) as Resolved.Draw.Look.MaterialPresetDto;
        if (!Number.isFinite(resolved.scale) || resolved.scale <= 0) {
            throw new InputError(`\`scale\` must be a number above 0, got ${resolved.scale}`, "scale");
        }
        if (!Number.isFinite(resolved.rotation)) {
            throw new InputError(`\`rotation\` must be a finite number of degrees, got ${resolved.rotation}`, "rotation");
        }
        const row = this.rowOf(resolved.preset);
        const size = this.sizeIn(row, resolved.unit, resolved.scale);
        const file = (name: string, sha256: string): Models.OCCT.DesignBuiltImage => ({ url: this.urlOf(resolved.preset, row, name), sha256 });
        return {
            color: "#ffffff",
            metallic: 1,
            roughness: 1,
            maps: {
                size,
                ...(resolved.rotation === 0 ? {} : { rotation: resolved.rotation }),
                baseColor: file(LOOK_PRESET_FILES.baseColor, row.sha256.baseColor),
                normal: file(LOOK_PRESET_FILES.normal, row.sha256.normal),
                orm: file(LOOK_PRESET_FILES.orm, row.sha256.orm),
            },
            faces: [],
        };
    }

    /**
     * Tells what a material preset of the texture library is: its name, kind, size, picture and
     * source.
     *
     * The picture shows the preset on a sphere 200 millimetres across, so its scale shows too;
     * `size`, what one copy of the images covers, is in `unit`.
     * @param inputs - The preset and the unit of length to give its size in
     * @returns What the preset is, with its picture
     * @group presets
     * @shortname material preset info
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const info = bitbybit.draw.look.materialPresetInfo({ preset: Bit.Inputs.Draw.Look.materialPresetEnum.carbonFiber, unit: Bit.Inputs.Base.unitOfLengthEnum.millimetre });
     * console.log(`${info.name}: one copy covers ${info.size[0]} x ${info.size[1]} mm`);
     * ```
     */
    materialPresetInfo(inputs: Inputs.Draw.Look.MaterialPresetInfoDto): LookMaterialPresetInfo {
        const resolved = resolveDto(Inputs.Draw.Look.MaterialPresetInfoDto, inputs) as Resolved.Draw.Look.MaterialPresetInfoDto;
        const row = this.rowOf(resolved.preset);
        return {
            preset: resolved.preset,
            name: row.name,
            category: row.category,
            size: this.sizeIn(row, resolved.unit, 1),
            thumbnail: { url: this.urlOf(resolved.preset, row, LOOK_PRESET_FILES.thumbnail), sha256: row.sha256.thumbnail },
            source: row.source,
        };
    }

    /**
     * Dresses a shape in a look, so drawing it draws every face with that look.
     *
     * The shape and the look are kept as they are, not copied, and the shape is not changed; a
     * look's images are laid on the faces as `auto` lays them unless the look says otherwise.
     * @param inputs - The shape and the look to draw it with
     * @returns The shape with its look, ready to draw
     * @group shapes
     * @shortname apply to shape
     * @drawable true
     * @beta
     * @example
     * ```typescript
     * const steel = bitbybit.draw.look.materialPreset({ preset: Bit.Inputs.Draw.Look.materialPresetEnum.brushedSteel });
     * const cylinder = await bitbybit.occt.shapes.solid.createCylinder({ radius: 40, height: 120, center: [0, 0, 0], direction: [0, 1, 0] });
     * await bitbybit.draw.drawAnyAsync({ entity: bitbybit.draw.look.applyToShape({ shape: cylinder, look: steel }) });
     * ```
     */
    applyToShape(inputs: Inputs.Draw.Look.ApplyToShapeDto<Inputs.OCCT.TopoDSShapePointer>): ShapeWithAppearance {
        if (!isRecord(inputs.shape)) {
            throw new InputError("`shape` must be a shape the Bitbybit OCCT Kernel made", "shape");
        }
        if (!isRecord(inputs.look)) {
            throw new InputError("`look` must be a look, such as one `draw.look.materialPreset` makes", "look");
        }
        return { shape: inputs.shape, appearance: inputs.look };
    }

    /**
     * Pairs a look with an original Manifold solid, so a solid made from it by booleans draws the
     * part from it in that look.
     *
     * Read the id with `manifold.evaluate.originalID` from the solid as made: a moved or joined one
     * reports -1, though its faces keep the id. The Manifold drawing options take the pairs as
     * `partLooks`.
     * @param inputs - The id of the original solid and the look of its part
     * @returns The pair, ready for `partLooks`
     * @group shapes
     * @shortname look for part
     * @drawable false
     * @beta
     * @example
     * ```typescript
     * const steel = bitbybit.draw.look.materialPreset({ preset: Bit.Inputs.Draw.Look.materialPresetEnum.brushedSteel });
     * const plate = await bitbybit.manifold.manifold.shapes.cube({ center: true, size: 100 });
     * const boss = await bitbybit.manifold.manifold.shapes.sphere({ radius: 40, circularSegments: 32 });
     * const bossId = await bitbybit.manifold.manifold.evaluate.originalID({ manifold: boss });
     * const joined = await bitbybit.manifold.manifold.booleans.unionTwo({ manifold1: plate, manifold2: boss });
     * const options = bitbybit.draw.optionsManifoldShapeMaterial({ faceColour: "#d0d0d0", partLooks: [bitbybit.draw.look.forPart({ originalID: bossId, look: steel })] });
     * await bitbybit.draw.drawAnyAsync({ entity: joined, options });
     * ```
     */
    forPart(inputs: Inputs.Draw.Look.PartLookDto): Inputs.Draw.Look.PartLookDto {
        if (!Number.isInteger(inputs.originalID) || inputs.originalID < 0) {
            throw new InputError(`\`originalID\` must be the id of an original solid, a whole number of at least 0, got ${inputs.originalID}`, "originalID");
        }
        if (!isRecord(inputs.look)) {
            throw new InputError("`look` must be a look, such as one `draw.look.materialPreset` makes", "look");
        }
        return { originalID: inputs.originalID, look: inputs.look };
    }

    private rowOf(preset: string): LookMaterialPresetRow {
        const row = PRESET_ROWS.get(preset);
        if (row === undefined) {
            throw new InputError(`\`preset\` must name a material preset of the texture library, got "${preset}"`, "preset");
        }
        return row;
    }

    private sizeIn(row: LookMaterialPresetRow, unit: Inputs.Base.unitOfLengthEnum, scale: number): Inputs.Base.Vector2 {
        const [width = 0, height = 0] = this.vector.mul({ vector: row.size, scalar: scale / this.math.millimetresPerUnit({ unit }) });
        return [width, height];
    }

    private urlOf(preset: string, row: LookMaterialPresetRow, file: string): string {
        return `${GlobalCDNProvider.BITBYBIT_CDN_URL}/${LOOK_PRESET_HOME}/${preset}/${row.version}/${file}`;
    }
}

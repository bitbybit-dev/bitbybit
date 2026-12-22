/* eslint-disable @typescript-eslint/no-namespace */
import type * as Models from "../models";
import { Base } from "@bitbybit-dev/base";

export namespace Draw {
    /**
     * Parameters for looks: the material presets of the texture library, by name, and a shape to dress
     * in a look so it draws with it. A look is how faces are drawn: a color, a metalness, a roughness
     * and the images laid on them.
     * @beta
     */
    export namespace Look {
        /**
         * The material presets of the texture library: woods, metals, fabrics, leathers, plastics,
         * stones and papers, each a color image, a normal map and an occlusion, roughness and
         * metalness image, with the size one copy of them covers.
         * @beta
         */
        export enum materialPresetEnum {
            oak = "oak",
            walnut = "walnut",
            cherry = "cherry",
            maple = "maple",
            ash = "ash",
            pine = "pine",
            teak = "teak",
            parquet = "parquet",
            rusticPlanks = "rustic-planks",
            osb = "osb",
            cork = "cork",
            bambooMat = "bamboo-mat",
            brushedSteel = "brushed-steel",
            satinSteel = "satin-steel",
            blackSteel = "black-steel",
            aluminum = "aluminum",
            scratchedAluminum = "scratched-aluminum",
            chrome = "chrome",
            gold = "gold",
            rustedIron = "rusted-iron",
            diamondPlate = "diamond-plate",
            corrugatedSteel = "corrugated-steel",
            carbonFiber = "carbon-fiber",
            linen = "linen",
            upholstery = "upholstery",
            felt = "felt",
            canvas = "canvas",
            knit = "knit",
            carpet = "carpet",
            blackLeather = "black-leather",
            brownLeather = "brown-leather",
            saddleLeather = "saddle-leather",
            redLeather = "red-leather",
            suede = "suede",
            blackPlastic = "black-plastic",
            whitePlastic = "white-plastic",
            texturedPlastic = "textured-plastic",
            rubber = "rubber",
            concrete = "concrete",
            lightConcrete = "light-concrete",
            whiteMarble = "white-marble",
            blackMarble = "black-marble",
            granite = "granite",
            terrazzo = "terrazzo",
            whiteTiles = "white-tiles",
            plaster = "plaster",
            cardboard = "cardboard",
            paper = "paper",
        }
        /**
         * The kinds of material the presets of the texture library are grouped in.
         * @beta
         */
        export enum materialCategoryEnum {
            wood = "wood",
            metal = "metal",
            fabric = "fabric",
            leather = "leather",
            plastic = "plastic",
            stone = "stone",
            paper = "paper",
        }
        /**
         * Feeds `draw.look.materialPreset` with the preset to make a look of, the unit of length the
         * model is in, and how much larger and how far turned its images are laid.
         * @beta
         */
        export class MaterialPresetDto {
            constructor(preset?: materialPresetEnum, unit?: Base.unitOfLengthEnum, scale?: number, rotation?: number) {
                if (preset !== undefined) { this.preset = preset; }
                if (unit !== undefined) { this.unit = unit; }
                if (scale !== undefined) { this.scale = scale; }
                if (rotation !== undefined) { this.rotation = rotation; }
            }
            /**
             * The material the look shows.
             * @default oak
             */
            preset?: materialPresetEnum | undefined = materialPresetEnum.oak;
            /**
             * The unit of length the model is in; the size one copy of the images covers, known in
             * millimetres, is given in it.
             * @default millimetre
             */
            unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.millimetre;
            /**
             * How many times larger than its real size the material is laid: 2 shows the grain or weave
             * twice as coarse.
             * @default 1
             * @minimum 0
             * @maximum Infinity
             * @exclusiveMinimum true
             * @step 0.1
             */
            scale?: number | undefined = 1;
            /**
             * How far the images are turned on the faces, in degrees counterclockwise.
             * @default 0
             * @minimum -Infinity
             * @maximum Infinity
             * @step 15
             */
            rotation?: number | undefined = 0;
        }
        /**
         * Feeds `draw.look.materialPresetInfo` with the preset to describe and the unit of length to
         * give its size in.
         * @beta
         */
        export class MaterialPresetInfoDto {
            constructor(preset?: materialPresetEnum, unit?: Base.unitOfLengthEnum) {
                if (preset !== undefined) { this.preset = preset; }
                if (unit !== undefined) { this.unit = unit; }
            }
            /**
             * The material to describe.
             * @default oak
             */
            preset?: materialPresetEnum | undefined = materialPresetEnum.oak;
            /**
             * The unit of length to give the size one copy of the images covers in.
             * @default millimetre
             */
            unit?: Base.unitOfLengthEnum | undefined = Base.unitOfLengthEnum.millimetre;
        }
        /**
         * Feeds `draw.look.applyToShape` with the shape to dress and the look it is drawn with, such as
         * one `draw.look.materialPreset` makes.
         * @beta
         */
        export class ApplyToShapeDto<T> {
            constructor(shape?: T, look?: Models.OCCT.DesignBuiltAppearance) {
                if (shape !== undefined) { this.shape = shape; }
                if (look !== undefined) { this.look = look; }
            }
            /**
             * The shape to draw with the look; it is not changed.
             * @default undefined
             */
            shape!: T;
            /**
             * How every face of the shape is drawn.
             * @default undefined
             */
            look!: Models.OCCT.DesignBuiltAppearance;
        }
        /**
         * Feeds `draw.look.forPart` with the id of an original Manifold solid and the look a solid made
         * from it draws that part in; in `partLooks` the last pair naming an id wins.
         * @beta
         */
        export class PartLookDto {
            constructor(originalID?: number, look?: Models.OCCT.DesignBuiltAppearance) {
                if (originalID !== undefined) { this.originalID = originalID; }
                if (look !== undefined) { this.look = look; }
            }
            /**
             * The id of the original solid, as `manifold.evaluate.originalID` reads it from the solid as
             * it was made, before it was moved or joined.
             * @default undefined
             * @minimum 0
             * @maximum Infinity
             * @step 1
             */
            originalID!: number;
            /**
             * How the faces that came from the original solid are drawn.
             * @default undefined
             */
            look!: Models.OCCT.DesignBuiltAppearance;
        }
    }
}

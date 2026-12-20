import type * as Inputs from "../inputs";
import type * as Models from "../models";

/**
 * What `draw.look.materialPresetInfo` tells of a material preset: its id, its name and kind, the
 * size one copy of its images covers, a small picture of it on a sphere 200 millimetres across, and
 * the name of the site its images were made from.
 * @beta
 */
export interface LookMaterialPresetInfo {
    preset: `${Inputs.Look.materialPresetEnum}`;
    name: string;
    category: `${Inputs.Look.materialCategoryEnum}`;
    size: Inputs.Base.Vector2;
    thumbnail: Models.OCCT.DesignBuiltImage;
    source: string;
}

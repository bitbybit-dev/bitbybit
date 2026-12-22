import type * as Inputs from "../inputs";

/** The images of a material preset, one string each: their names in its folder, or their SHA-256 as lowercase hexadecimal. */
export interface LookMaterialPresetMaps {
    baseColor: string;
    normal: string;
    orm: string;
}

/** The files of a material preset, its images and its picture, one string each: their names in its folder, or their SHA-256 as lowercase hexadecimal. */
export interface LookMaterialPresetFiles extends LookMaterialPresetMaps {
    thumbnail: string;
}

/** A material preset of the texture library: its name and kind, the folder version its files sit in, the size in millimetres one copy of its images covers, the site they were made from, the SHA-256 of each file and of the KTX2 twin beside each image. */
export interface LookMaterialPresetRow {
    name: string;
    category: `${Inputs.Draw.Look.materialCategoryEnum}`;
    version: string;
    size: [number, number];
    source: string;
    sha256: LookMaterialPresetFiles;
    ktx2: LookMaterialPresetMaps;
}

/** Every material preset of the texture library, by id. */
export type LookMaterialPresetTable = Readonly<Record<`${Inputs.Draw.Look.materialPresetEnum}`, LookMaterialPresetRow>>;

/** An image of the texture library as its KTX2 twin is found: the image's file name, the twin's file name and the twin's SHA-256. */
export interface LookPresetTwin {
    file: string;
    twin: string;
    sha256: string;
}

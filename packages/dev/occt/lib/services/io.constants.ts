import * as Inputs from "../api/inputs";

export const STL_ANGULAR_DEFLECTION = 0.5;

export const NAME_FORMATS_BY_KERNEL_VALUE: readonly Inputs.OCCT.gltfNameFormatEnum[] = [
    Inputs.OCCT.gltfNameFormatEnum.empty,
    Inputs.OCCT.gltfNameFormatEnum.product,
    Inputs.OCCT.gltfNameFormatEnum.instance,
    Inputs.OCCT.gltfNameFormatEnum.instanceOrProduct,
    Inputs.OCCT.gltfNameFormatEnum.productOrInstance,
    Inputs.OCCT.gltfNameFormatEnum.productAndInstance,
    Inputs.OCCT.gltfNameFormatEnum.productAndInstanceAndOcaf,
];

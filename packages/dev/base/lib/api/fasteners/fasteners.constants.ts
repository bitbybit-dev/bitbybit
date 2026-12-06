export const SCREW_HEAD_LENGTHS = ["headDiameter", "headHeight", "socketSize", "socketDepth", "threadLength", "counterboreDiameter", "counterboreDepth"] as const;
export const FLAT_HEAD_LENGTHS = ["headDiameter", "headHeight", "socketSize", "socketDepth", "threadLength", "countersinkDiameter"] as const;
export const HEX_BOLT_LENGTHS = ["acrossFlats", "headHeight", "threadLength"] as const;
export const HEX_NUT_LENGTHS = ["acrossFlats", "height"] as const;
export const FLANGE_BOLT_LENGTHS = ["acrossFlats", "flangeDiameter", "flangeThickness", "headHeight", "threadLength"] as const;
export const FLANGE_NUT_LENGTHS = ["acrossFlats", "flangeDiameter", "flangeThickness", "height"] as const;
export const WASHER_LENGTHS = ["innerDiameter", "outerDiameter", "thickness"] as const;
export const SET_SCREW_LENGTHS = ["socketSize", "socketDepth", "pointDiameter", "pointLength", "pointRadius", "shortUpTo"] as const;

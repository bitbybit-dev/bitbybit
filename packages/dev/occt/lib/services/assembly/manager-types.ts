import type * as Models from "../../api/models";

/** What the kernel reads of a label: its info, or the reason it reads none. */
export interface KernelLabelInfo extends Partial<Models.OCCT.LabelInfo> {
    readonly error?: string;
}

export interface KernelPart extends Omit<Models.OCCT.AssemblyPartDef<unknown>, "shape"> {
    shapeIndex: number;
}

export interface KernelPartUpdate extends Omit<Models.OCCT.AssemblyPartUpdateDef<unknown>, "shape"> {
    shapeIndex?: number;
}

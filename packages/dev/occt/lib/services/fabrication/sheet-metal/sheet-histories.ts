import type { TopoDS_Shape } from "../../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type * as Models from "../../../api/models";
import type { KernelHistory } from "../../base/history";
import { historiesFromKernel } from "../../base/history";

const madeFrom = new WeakMap<TopoDS_Shape, KernelHistory[]>();

export function keepSheetHistories(shape: TopoDS_Shape, histories: KernelHistory[]): void {
    madeFrom.set(shape, histories);
}

/**
 * What each input of the sheet metal operation that returned `shape` became, one history per input
 * shape as the kernel gives them: the drawn face for a plate, the sheet otherwise, both sheets for a
 * join and none for a contour, a loft or a sweep. Undefined for a shape no sheet metal operation
 * returned.
 */
export function sheetHistoriesOf(shape: TopoDS_Shape): Models.OCCT.ShapeHistory[] | undefined {
    const histories = madeFrom.get(shape);
    return histories === undefined ? undefined : historiesFromKernel(histories);
}

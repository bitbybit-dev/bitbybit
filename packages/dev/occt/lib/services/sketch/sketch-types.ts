import type { TopoDS_Shape } from "../../../bitbybit-dev-occt/bitbybit-dev-occt";
import type { DrawnOutline } from "./outline-types";

export interface DrawnSketch extends DrawnOutline { shape: TopoDS_Shape }

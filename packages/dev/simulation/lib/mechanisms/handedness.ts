import type { BitbybitSettings } from "@bitbybit-dev/base";
import { Base } from "@bitbybit-dev/base";

export const isLeftHanded = ({ coordinateSystem }: BitbybitSettings): boolean => coordinateSystem === Base.coordinateSystemEnum.leftHanded;

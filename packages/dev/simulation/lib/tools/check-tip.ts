import { checkWithin, say } from "../mechanisms/check-values";
import type { Fields, Issues } from "../mechanisms/mechanism-types";
import { tidyNumber } from "./bodies";
import { tipOf, TIPS } from "./end-mill-tip";
import type { EndMillSizes } from "./tools-types";
import { MILL_TIP } from "./tools.constants";

export const checkTip = (issues: Issues, fields: Fields): void => {
    const { tip, angle } = fields;
    if (!Object.keys(TIPS).some(name => name === tip)) {
        say(issues, "tip", `must be one of ${Object.keys(TIPS).join(", ")}`);
    }
    checkWithin(issues, fields, ["cornerRadius", "tipDiameter"], [0, Infinity], "");
    if (!(typeof angle === "number" && angle > 0 && angle <= MILL_TIP.widestAngle)) {
        say(issues, "angle", `must be a number above 0, and at most ${MILL_TIP.widestAngle}`);
    }
};

export const tipIssues = (sizes: EndMillSizes): Issues => {
    const issues: Issues = [];
    const { end, corner } = tipOf(sizes);
    const isTaper = sizes.tip === "taper";
    if (isTaper && tidyNumber(2 * end) >= tidyNumber(sizes.diameter)) {
        say(issues, "tipDiameter", `is ${tidyNumber(2 * end)} and must be smaller than \`diameter\`: the sides run from the one to the other`);
    }
    if (tidyNumber(corner) > tidyNumber(end)) {
        say(issues, "cornerRadius", `is ${tidyNumber(corner)} and must be at most ${tidyNumber(end)}, half of \`${isTaper ? "tipDiameter" : "diameter"}\``);
    }
    return issues;
};

/**
 * The colors a collision report is drawn in: of what touches, and of what is only near.
 * @beta
 */
export interface CollisionColors {
    colorTouching: string;
    colorNear: string;
}

/**
 * How the labels beside a drawn collision report look, and whether there are any.
 * @beta
 */
export interface CollisionLabelStyle extends CollisionColors {
    labelSize: number;
    drawLabels: boolean;
}

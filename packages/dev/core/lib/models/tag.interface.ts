/** Where a tag stands in the scene. */
export interface TagPosition {
    x: number;
    y: number;
    z: number;
}

export interface TagInterface {
    text: string;
    position: TagPosition;
    colour: string;
    size: number;
    adaptDepth: boolean;
    needsUpdate: boolean;
    id: string;
}
import type { CutListRow } from "../shelf/shelf-types";

export interface PanelHandlers {
    onFocus: (key?: string) => void;
    onDownload: () => void;
}

export interface Panel {
    showQuote: (price: number, cutList: readonly CutListRow[]) => void;
    showStatus: (text: string) => void;
}

export interface Field {
    element: HTMLElement;
    sync: () => void;
}

export interface Choice {
    value: string;
    title: string;
    picture?: HTMLElement;
}

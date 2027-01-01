export class SceneShowing {
    private isShown = true;
    private isWanted = true;

    constructor(private readonly shownWhile: (() => boolean) | undefined) { }

    get now(): boolean { return this.isShown; }

    turns(isWanted: boolean = this.isWanted): boolean {
        this.isWanted = isWanted;
        const before = this.isShown;
        this.isShown = isWanted && this.shownWhile?.() !== false;
        return this.isShown !== before;
    }
}

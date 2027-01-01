export class ScenePictures {
    private readonly pictures = new Map<string, HTMLImageElement>();

    constructor(private readonly loaded: () => void) { }

    get(address: string): HTMLImageElement | undefined {
        const known = this.pictures.get(address);
        if (known) {
            return known.complete && known.naturalWidth > 0 ? known : undefined;
        }
        const picture = new Image();
        picture.crossOrigin = "anonymous";
        picture.decoding = "async";
        picture.onload = (): void => { this.loaded(); };
        picture.src = address;
        this.pictures.set(address, picture);
        return undefined;
    }

    clear(): void {
        for (const picture of this.pictures.values()) {
            picture.onload = null;
            picture.removeAttribute("src");
        }
        this.pictures.clear();
    }
}

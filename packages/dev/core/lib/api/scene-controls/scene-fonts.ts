export function followFonts({ fonts }: Document, loaded: () => void): () => void {
    const faces = fonts as FontFaceSet | undefined;
    faces?.addEventListener("loadingdone", loaded);
    return () => { faces?.removeEventListener("loadingdone", loaded); };
}

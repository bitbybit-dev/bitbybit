import type * as BABYLON from "@babylonjs/core";
import { GREASED_LINE_BUFFER_KINDS } from "./constants";

const buffersInUse = new WeakMap<BABYLON.Mesh, readonly BABYLON.Buffer[]>();

const buffersOf = (line: BABYLON.Mesh): BABYLON.Buffer[] => GREASED_LINE_BUFFER_KINDS.flatMap(kind => line.getVertexBuffer(kind)?.getWrapperBuffer() ?? []);

export function freeOutgrownBuffers(line: BABYLON.Mesh): void {
    const now = buffersOf(line);
    buffersInUse.get(line)?.filter(buffer => !now.includes(buffer)).forEach(buffer => { buffer.dispose(); });
    buffersInUse.set(line, now);
}

export function freeBuffersWithLine(line: BABYLON.Mesh): void {
    buffersInUse.set(line, buffersOf(line));
    line.onDisposeObservable.addOnce(() => { buffersInUse.get(line)?.forEach(buffer => { buffer.dispose(); }); });
}

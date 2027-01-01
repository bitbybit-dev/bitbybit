import type { BitbybitOcctModule } from "@bitbybit-dev/occt/bitbybit-dev-occt/bitbybit-dev-occt";
import type { DataInput } from "./occ-worker";
import { initializationComplete, onMessageInput } from "./occ-worker";

type WorkerMessage = { data: unknown };

export class OCCTWorkerMock {
    initializationComplete = (occ: BitbybitOcctModule, plugins: unknown, doNotPost?: boolean, restart?: () => unknown): void => { initializationComplete(occ, plugins, doNotPost, restart); };
    onMessageInput = (inputs: DataInput): void => {
        onMessageInput(inputs, (res: unknown) => {
            if (this.onmessage) {
                this.onmessage({ data: res });
            } else {
                console.log("No onmessage function defined");
            }
        });
    };

    postMessage(data: DataInput | "busy"): void {
        if (data !== "busy") {
            this.onMessageInput(data);
        }
    }

    onmessage!: (message: WorkerMessage) => void;
}
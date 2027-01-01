import type { DataInput } from "./manifold-worker";
import { initializationComplete, onMessageInput } from "./manifold-worker";

type WorkerMessage = { data: unknown };

export class ManifoldWorkerMock {
    initializationComplete = (jscad: unknown, plugins: unknown, doNotPost?: boolean): void => { initializationComplete(jscad, plugins, doNotPost); };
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
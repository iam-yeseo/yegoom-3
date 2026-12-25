import { IgbtDrive, type DriveTarget } from "./igbt";

// These globals exist on AudioWorkletGlobalScope, outside the DOM typings.
declare const sampleRate: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

class SubwayDriveProcessor extends AudioWorkletProcessor {
  private drive = new IgbtDrive(sampleRate);
  private running = true;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<DriveTarget | null>) => { if (event.data) this.drive.target = event.data; else this.running = false; };
  }
  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    this.drive.render(outputs[0][0], outputs[0][1]);
    return this.running;
  }
}

registerProcessor("subway-igbt", SubwayDriveProcessor);

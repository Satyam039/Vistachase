import { EventEmitter } from "node:events";

export interface VehiclePingEvent {
  vehicleId: string;
  runId: string | null;
  latitude: number;
  longitude: number;
  heading: number;
  speedKmh: number;
  accuracyMeters: number | null;
  source: string;
  timestamp: string;
}

class TrackingEventHub {
  private emitter = new EventEmitter();

  constructor() {
    // Multiple concurrent SSE connections from admin/driver/customer tabs share one hub.
    this.emitter.setMaxListeners(250);
  }

  publishVehicleUpdate(event: VehiclePingEvent): void {
    this.emitter.emit("fleet", event);
    this.emitter.emit(`vehicle:${event.vehicleId}`, event);
    if (event.runId) {
      this.emitter.emit(`run:${event.runId}`, event);
    }
  }

  subscribeFleet(listener: (event: VehiclePingEvent) => void): () => void {
    this.emitter.on("fleet", listener);
    return () => this.emitter.off("fleet", listener);
  }

  subscribeVehicle(vehicleId: string, listener: (event: VehiclePingEvent) => void): () => void {
    const channel = `vehicle:${vehicleId}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }

  subscribeRun(runId: string, listener: (event: VehiclePingEvent) => void): () => void {
    const channel = `run:${runId}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }
}

export const trackingHub = new TrackingEventHub();

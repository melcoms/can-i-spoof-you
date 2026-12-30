// The parts of the Workers runtime that this uses.
declare module "cloudflare:workers" {
  interface Storage {
    get<T>(key: string): Promise<T | undefined>;
    put<T>(key: string, value: T): Promise<void>;
    setAlarm(time: number): Promise<void>;
    deleteAll(): Promise<void>;
  }
  export abstract class DurableObject<Env = unknown> {
    protected readonly ctx: { storage: Storage };
    protected readonly env: Env;
  }
}

// One switch for infrastructure: REDIS_URL set → real Redis (cache, rate limits, task state, Redis Streams broker).
// Not set → in-memory stand-ins with the same contracts. Nothing else in the code changes.
import { MemoryKV, RedisKV, type KeyValueStore } from "./kv.js";
import { MemoryBroker, RedisStreamsBroker, type Broker } from "./broker.js";
export * from "./kv.js";
export * from "./broker.js";

let kv: KeyValueStore | undefined;
let broker: Broker | undefined;

export function infraMode() { return process.env.REDIS_URL ? `redis (${process.env.REDIS_URL.replace(/\/\/[^@]*@/, "//***@")})` : "in-memory"; }
export function getKV(): KeyValueStore { return (kv ??= process.env.REDIS_URL ? new RedisKV(process.env.REDIS_URL, "cs1:") : new MemoryKV()); }
export function getBroker(): Broker { return (broker ??= process.env.REDIS_URL ? new RedisStreamsBroker(process.env.REDIS_URL) : new MemoryBroker()); }

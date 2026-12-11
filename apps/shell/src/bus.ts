// The only way micro-frontends talk to each other: typed events on a bus the shell owns. Given.
// No MFE imports another MFE's code. Change an event's shape → bump the contract major version.
export interface Events {
  "answer:shown": { taskId: string; state: string; question: string };
  "approval:needed": { taskId: string; question: string; text?: string };
  "approval:decided": { taskId: string; decision: "APPROVE" | "REJECT" };
}
export type EventName = keyof Events;
export interface EventBus {
  on<K extends EventName>(type: K, handler: (detail: Events[K]) => void): () => void;
  emit<K extends EventName>(type: K, detail: Events[K]): void;
  listenerCount(type?: EventName): number;
}
export function createBus(): EventBus {
  const handlers = new Map<string, Set<(d: any) => void>>();
  return {
    on(type, handler) {
      const set = handlers.get(type) ?? new Set();
      set.add(handler); handlers.set(type, set);
      return () => { set.delete(handler); };
    },
    emit(type, detail) {
      for (const h of [...(handlers.get(type) ?? [])]) {
        try { h(detail); } catch (e) { console.error(`[bus] a listener for ${type} threw:`, e); } // one bad listener can't break the others
      }
    },
    listenerCount(type) {
      if (type) return handlers.get(type)?.size ?? 0;
      let n = 0; for (const s of handlers.values()) n += s.size; return n;
    },
  };
}

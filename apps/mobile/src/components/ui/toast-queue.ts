export function createToastQueue() {
  const entries = new Map<number, { message: string; actionable: boolean }>();
  const listeners = new Set<() => void>();
  let position = 0;
  let total = 0;
  let snapshot = { id: null as number | null, position, total };
  const emit = () => {
    snapshot = { id: entries.keys().next().value ?? null, position, total };
    for (const listener of listeners) listener();
  };
  const remove = (id: number) => {
    const current = snapshot.id === id;
    if (!entries.delete(id)) return;
    if (current && entries.size > 0) position++;
    emit();
  };
  return {
    register(id: number, message: string, actionable: boolean) {
      if (
        !actionable &&
        [...entries.values()].some((entry) => !entry.actionable && entry.message === message)
      )
        return () => undefined;
      if (entries.size === 0) {
        position = 1;
        total = 0;
      }
      entries.set(id, { message, actionable });
      total++;
      emit();
      return () => remove(id);
    },
    remove,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

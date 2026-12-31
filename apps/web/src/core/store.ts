import { useSyncExternalStore } from 'react'

/** Tiny observable state. Components re-render only when the selected value changes. */
export class Store<T extends object> {
  private subs = new Set<() => void>()
  constructor(public value: T) {}
  set(patch: Partial<T>) {
    let changed = false
    for (const k in patch) if (!Object.is(this.value[k], patch[k])) { changed = true; break }
    if (!changed) return
    this.value = { ...this.value, ...patch }
    this.subs.forEach((s) => s())
  }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  get = () => this.value
}
export const useStore = <T, S>(store: { subscribe: (f: () => void) => () => void; get: () => T }, pick: (v: T) => S): S =>
  useSyncExternalStore(store.subscribe, () => pick(store.get()))

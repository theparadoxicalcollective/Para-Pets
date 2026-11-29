/** Outdoor scenery shares a small loading budget. One slot per distinct
 * responsive URL, not per copy of the same decor. Pending offscreen mounts
 * can cancel, and newly visible/interactive artwork wins the next slot.
 * Successful URLs stay ready for subsequent camera visits. */
type Subscriber = { priority: () => number; ready: (source: string) => void };
type Request = { subscribers: Set<Subscriber>; started: boolean };
export const WORLD_ARTWORK_LOAD_LIMIT = 4;
export class WorldArtworkQueue {
  private requests = new Map<string, Request>();
  private loaded = new Map<string, string>();
  private scheduled = false;
  private inputActive = false;
  constructor(private limit = WORLD_ARTWORK_LOAD_LIMIT) {}
  subscribe(key: string, priority: () => number, ready: (source: string) => void) {
    const cached = this.loaded.get(key);
    if (cached) { ready(cached); return () => {}; }
    let request = this.requests.get(key);
    if (!request) { request = { subscribers: new Set(), started: false }; this.requests.set(key, request); }
    const subscriber = {priority, ready};
    request.subscribers.add(subscriber);
    if (request.started) ready(key);
    else this.schedule();
    return () => {
      request!.subscribers.delete(subscriber);
      // Once started, a browser may continue fetching even if its last
      // element unmounts. Release the slot so the current viewport can load.
      if (!request!.subscribers.size && this.requests.get(key) === request) {
        this.requests.delete(key); this.schedule();
      }
    };
  }

  finish(key: string, source?: string) {
    if (source) this.loaded.set(key, source);
    this.requests.delete(key);
    this.schedule();
  }

  /** Take pressure off image decoding during responsive touch movement.
   * Existing downloads finish; the next slots resume normally on release. */
  setInputActive(active: boolean) {
    if (active === this.inputActive) return;
    this.inputActive = active;
    this.schedule();
  }

  private schedule() {
    if (this.scheduled) return;
    // Wait for the whole React commit to register its subscriptions before
    // choosing winners; DOM ordering must not decide loading priority.
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      let slots = (this.inputActive ? Math.min(2, this.limit) : this.limit) - [...this.requests.values()].filter(request => request.started).length;
      if (slots <= 0) return;
      const waiting = [...this.requests.entries()].filter(([,r])=>!r.started)
        .map(([key,r])=>({key,r,priority:Math.min(...[...r.subscribers].map(s=>s.priority()))}))
        .sort((a,b)=>a.priority-b.priority);
      for (const {key,r} of waiting) {
        if (slots-- <= 0) break;
        r.started=true;
        for (const subscriber of r.subscribers) subscriber.ready(key);
      }
    });
  }
}

function createBackgroundJobs() {
  const timers = new Set();
  const active = new Set();
  let accepting = true;
  function run(work) {
    if (!accepting) return Promise.resolve();
    const pending = Promise.resolve().then(work);
    active.add(pending);
    pending.then(() => active.delete(pending), () => active.delete(pending));
    return pending;
  }
  function schedule(work, delay) {
    if (!accepting) return;
    const timer = setTimeout(() => {
      timers.delete(timer);
      run(work).catch(() => {});
    }, Math.max(0, delay));
    timers.add(timer);
    timer.unref?.();
  }
  function stop() {
    accepting = false;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }
  async function drain() { await Promise.allSettled([...active]); }
  return { run, schedule, stop, drain };
}

module.exports = { createBackgroundJobs };

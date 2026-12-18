async function databaseReady(connection, timeoutMs = 1500, requireTransactions = false) {
  if (connection.readyState !== 1 || !connection.db) return false;
  let timer;
  try {
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); });
    const ping = (async () => {
      await connection.db.command({ ping: 1 }, { maxTimeMS: timeoutMs });
      if (!requireTransactions) return true;
      const topology = await connection.db.command({ hello: 1 }, { maxTimeMS: timeoutMs });
      return Boolean((topology.setName || topology.msg === 'isdbgrid') &&
        topology.logicalSessionTimeoutMinutes != null);
    })().catch(() => false);
    return await Promise.race([ping, timeout]);
  } catch (_error) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function logEvent(event, fields = {}, write = console.info) {
  write(JSON.stringify({ timestamp: new Date().toISOString(), event, ...fields }));
}

function requestLog(req, res, next) {
  const started = process.hrtime.bigint();
  res.once('finish', () => {
    logEvent('http.request', {
      method: req.method,
      route: req.route?.path ? String(req.route.path) : 'unmatched',
      status: res.statusCode,
      durationMs: Number(process.hrtime.bigint() - started) / 1e6
    });
  });
  next();
}

module.exports = { databaseReady, logEvent, requestLog };

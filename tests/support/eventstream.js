// AWS-Ereignisstrom (application/vnd.amazon.eventstream) für simulierte Antworten von bedrock-runtime.
// Prüfsummen bleiben 0, der KI-Server liest sie nicht.
function header(name, value) {
  const n = Buffer.from(name), v = Buffer.from(value);
  const b = Buffer.alloc(1 + n.length + 1 + 2 + v.length);
  let i = 0;
  b[i++] = n.length; n.copy(b, i); i += n.length;
  b[i++] = 7; b.writeUInt16BE(v.length, i); i += 2; v.copy(b, i);
  return b;
}
function message(headers, payload) {
  const h = Buffer.concat(Object.entries(headers).map(([k, v]) => header(k, v)));
  const p = Buffer.from(payload);
  const total = 12 + h.length + p.length + 4;
  const pre = Buffer.alloc(12);
  pre.writeUInt32BE(total, 0); pre.writeUInt32BE(h.length, 4);
  return Buffer.concat([pre, h, p, Buffer.alloc(4)]);
}
/* Claude-Ereignisse → Ereignisstrom wie bei InvokeModelWithResponseStream */
function eventStream(events) {
  return Buffer.concat(events.map(e => message(
    { ':event-type': 'chunk', ':content-type': 'application/json', ':message-type': 'event' },
    JSON.stringify({ bytes: Buffer.from(JSON.stringify(e)).toString('base64') })
  )));
}
function exceptionMessage(type, text) {
  return message({ ':exception-type': type, ':content-type': 'application/json', ':message-type': 'exception' }, JSON.stringify({ message: text }));
}
module.exports = { eventStream, exceptionMessage };

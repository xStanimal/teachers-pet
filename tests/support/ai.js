// Simulierte KI (Claude und Gemini): zeichnet jede Anfrage auf und antwortet mit festen Daten.
// So lässt sich prüfen, was die App wirklich an die KI schicken würde, ohne Schlüssel und ohne Kosten.

/* responder(request) → { json } (Antwort als Objekt, wird zu Text) oder { status } (Fehler) */
async function fakeAi(context, responder = () => ({ status: 400 })) {
  const requests = [];
  await context.route(/^https:\/\/generativelanguage\.googleapis\.com\//, async route => {
    const body = route.request().postDataJSON();
    const req = { provider: 'gemini', url: route.request().url(), headers: route.request().headers(), body };
    requests.push(req);
    const r = await responder(req);
    if (r.status) return route.fulfill({ status: r.status, contentType: 'application/json', body: JSON.stringify({ error: { message: 'simuliert ' + r.status } }) });
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(r.json) }] }, finishReason: 'STOP' }] })
    });
  });
  await context.route(/^https:\/\/api\.anthropic\.com\//, async route => {
    const body = route.request().postDataJSON();
    const req = { provider: 'anthropic', url: route.request().url(), headers: route.request().headers(), body };
    requests.push(req);
    const r = await responder(req);
    if (r.status) return route.fulfill({ status: r.status, contentType: 'application/json', body: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'simuliert ' + r.status } }) });
    const text = JSON.stringify(r.json);
    const ev = (o) => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
    const sse = ev({ type: 'message_start', message: { id: 'msg_test', role: 'assistant', content: [] } }) +
      ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }) +
      ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }) +
      ev({ type: 'content_block_stop', index: 0 }) +
      ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' } }) +
      ev({ type: 'message_stop' });
    return route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse });
  });
  return requests;
}

/* Ein kleines, gültiges Arbeitsblatt im Format AI_WORKSHEET_SCHEMA (mit Grafik, Lücke, Schreiblinien) */
function sampleWorksheet() {
  return {
    title: 'Simple Past – Übung',
    notes: '',
    selfCheck: ['Ich kann das Simple Past bilden.', 'Ich erkenne Signalwörter.'],
    blocks: [
      { label: 'Info: Simple Past', type: 'info', points: 0, html: '<p>Regelmäßige Verben bekommen <b>-ed</b>.</p>', lines: 0, minutes: 2, level: 0, tip: '', solutionHtml: '' },
      { label: 'Aufgabe 1: Lückentext', type: 'luecke', points: 4, html: "<p>Yesterday I <span class='blank-inline'>played</span> (play) football.</p><p>She <span class='blank-inline'>watched</span> (watch) TV.</p><p>„play“ ist <span class='ws-mark'>☐</span> regelmäßig ☐ unregelmäßig.</p>", lines: 0, minutes: 5, level: 1, tip: 'Achte auf -ed.', solutionHtml: '' },
      { label: 'Aufgabe 2: Zahlenstrahl', type: 'sonstige', points: 2, html: '<p>Markiere 0,5 auf dem Zahlenstrahl.</p>', lines: 0, minutes: 3, level: 2, tip: '', solutionHtml: '<p>siehe Markierung</p>',
        figure: { kind: 'numberline', size: 'small', caption: 'Zahlenstrahl', specJson: JSON.stringify({ min: 0, max: 1, step: 0.25, marks: [{ value: 0.5, label: 'A' }] }) } },
      { label: 'Aufgabe 3: Schreibaufgabe', type: 'freitext', points: 6, html: '<p>Schreibe drei Sätze über dein Wochenende.</p>', lines: 5, minutes: 10, level: 3, tip: '', solutionHtml: '<p>On Saturday I visited my grandma. We played cards and baked a cake. On Sunday I watched a film with my friends.</p>' }
    ]
  };
}

module.exports = { fakeAi, sampleWorksheet };

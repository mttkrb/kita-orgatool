// Am Eingang ist die Anmeldeliste auf mehreren Handys offen. Absagen und Check-ins der
// anderen müssen ohne Neuladen der Seite ankommen, ohne jemanden beim Eintragen zu stören.
const test = require("node:test");
const assert = require("node:assert/strict");
const { ladeSeite, warte } = require("./seite");

async function liste(){
  const s = ladeSeite("orga.html");
  const w = s.window, $ = id => w.document.getElementById(id);
  await s.geladen;
  $("key").value = "demo"; $("login").click();
  await warte(() => !$("view-list").classList.contains("hidden"), "Übersicht");
  await w.eval(`openSignups(events.find(e => e.id === "e-neu"))`);
  await warte(() => /Anne Vogt/.test($("su-table").textContent), "Liste");
  // Inzwischen sagt Anne über ihren persönlichen Link ab
  w.eval(`demoSignups.find(x => x.id === "s3").status = "absage"`);
  return { s, w, $ };
}
const abgemeldet = $ => /Anne Vogt\s*abgemeldet/.test($("su-table").textContent);

test("Liste lädt von selbst neu und zeigt die Absage", async () => {
  const { s, w, $ } = await liste();
  try{
    assert.ok(!abgemeldet($));
    assert.match($("su-stand").textContent, /^Stand \d\d:\d\d Uhr\. Die Liste lädt sich alle 30 Sekunden/);
    await w.eval("signupsAuffrischen(false)");
    assert.ok(abgemeldet($));
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Zurück in den Tab lädt sofort neu", async () => {
  const { s, w, $ } = await liste();
  try{
    w.document.dispatchEvent(new w.Event("visibilitychange"));
    await warte(() => abgemeldet($), "Absage sichtbar");
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Kein Neuladen, während jemand von Hand einträgt", async () => {
  const { s, w, $ } = await liste();
  try{
    $("manual").click();
    $("m-name").value = "Frau Sommer";
    await w.eval("signupsAuffrischen(false)");
    assert.ok(!abgemeldet($), "Formular offen: Liste bleibt stehen");
    assert.equal($("m-name").value, "Frau Sommer");
    // Aktualisieren von Hand lädt trotzdem
    $("reload").click();
    await warte(() => abgemeldet($), "von Hand geladen");
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Kein Neuladen in einer anderen Ansicht", async () => {
  const { s, w, $ } = await liste();
  try{
    $("back-2").click();
    await warte(() => $("view-signups").classList.contains("hidden"), "Übersicht");
    const vorher = $("su-table").innerHTML;
    await w.eval("signupsAuffrischen(false)");
    assert.equal($("su-table").innerHTML, vorher);
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

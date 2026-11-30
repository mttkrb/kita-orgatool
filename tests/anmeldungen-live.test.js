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

test("Im Hintergrund kein Neuladen", async () => {
  const { s, w, $ } = await liste();
  try{
    Object.defineProperty(w.document, "hidden", { configurable:true, get:() => true });
    await w.eval("signupsAuffrischen(false)");
    assert.ok(!abgemeldet($), "Tab im Hintergrund: nichts geladen");
    // Zurück im Vordergrund lädt es sofort
    Object.defineProperty(w.document, "hidden", { configurable:true, get:() => false });
    w.document.dispatchEvent(new w.Event("visibilitychange"));
    await warte(() => abgemeldet($), "Absage sichtbar");
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Netzfehler beim Neuladen: alte Liste bleibt stehen", async () => {
  const { s, w, $ } = await liste();
  try{
    const vorher = $("su-table").innerHTML;
    const stand = $("su-stand").textContent.match(/^Stand (\d\d:\d\d)/)[1];
    w.eval(`window._echt = db.listSignups; db.listSignups = async () => { throw new Error("Failed to fetch"); }`);
    await w.eval("signupsAuffrischen(false)");
    assert.equal($("su-table").innerHTML, vorher, "Liste unverändert");
    assert.match($("su-stand").textContent,
      new RegExp("^Konnte um \\d\\d:\\d\\d Uhr nicht neu laden\\. Die Liste zeigt den Stand von " + stand + " Uhr"));
    // Auch von Hand bleibt die Liste stehen
    $("reload").click();
    await warte(() => !w.eval("signupsLaedt"), "von Hand fertig");
    assert.equal($("su-table").innerHTML, vorher);
    // Wieder Netz: Absage kommt an, Hinweis wieder normal
    w.eval(`db.listSignups = window._echt`);
    await w.eval("signupsAuffrischen(false)");
    assert.ok(abgemeldet($));
    assert.match($("su-stand").textContent, /^Stand \d\d:\d\d Uhr\. Die Liste lädt sich/);
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Scheitert nur ein Teil, etwa die Zahlungen, bleibt die alte Liste stehen", async () => {
  const { s, w, $ } = await liste();
  try{
    const vorher = $("su-table").innerHTML;
    w.eval(`db.payments = async () => { throw new Error("Failed to fetch"); };
            db.attendance = async () => { throw new Error("Failed to fetch"); };
            db.waivers = async () => { throw new Error("Failed to fetch"); };
            current.payment = { adults:3 }; current.checkin = true;`);
    await w.eval("signupsAuffrischen(false)");
    assert.equal($("su-table").innerHTML, vorher, "nicht ohne Zahlungen neu gezeichnet");
    assert.match($("su-stand").textContent, /^Konnte um/);
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Erstes Laden scheitert: Fehlermeldung statt leerer Liste", async () => {
  const s = ladeSeite("orga.html");
  const w = s.window, $ = id => w.document.getElementById(id);
  try{
    await s.geladen;
    $("key").value = "demo"; $("login").click();
    await warte(() => !$("view-list").classList.contains("hidden"), "Übersicht");
    w.eval(`db.listSignups = async () => { throw new Error("Failed to fetch"); }`);
    await w.eval(`openSignups(events.find(e => e.id === "e-neu"))`);
    assert.match($("su-table").textContent, /Failed to fetch/);
    assert.equal($("su-stand").textContent, "");
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

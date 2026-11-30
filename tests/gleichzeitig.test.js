// Mehrere Leute im Orgateam bearbeiten dieselbe Veranstaltung. Speichern schickt die ganze
// Veranstaltung und Planung; ohne Prüfung überschreibt der Letzte still die Änderungen der
// anderen. Der Editor vergleicht deshalb vor dem Speichern mit dem Stand beim Öffnen.
const test = require("node:test");
const assert = require("node:assert/strict");
const { ladeSeite, warte } = require("./seite");

async function orga(){
  const s = ladeSeite("orga.html");
  const w = s.window, $ = id => w.document.getElementById(id);
  await s.geladen;
  $("key").value = "demo"; $("login").click();
  await warte(() => !$("view-list").classList.contains("hidden"), "Übersicht");
  return { s, w, $ };
}
const kategorien = w => w.eval(`demoEvents.find(e => e.id === "e-neu").categories.map(c => c.label)`);

test("Andere Person hat Mitbringsel geändert: Rückfrage, Abbrechen speichert nichts", async () => {
  const { s, w, $ } = await orga();
  try{
    await w.eval(`openEditor(events.find(e => e.id === "e-neu"))`);
    // Jemand anderes speichert inzwischen eine neue Kategorie
    w.eval(`demoEvents.find(e => e.id === "e-neu").categories.push({ id:"brot", label:"Brot", target:2 })`);
    $("e-place").value = "Turnhalle";
    let gefragt = "";
    w.confirm = text => { gefragt = text; return false; };
    $("save").click();
    await warte(() => /Nicht gespeichert/.test($("edit-msg").textContent), "Meldung");
    assert.match(gefragt, /Geändert: Mitbringsel-Kategorien\./);
    assert.match($("edit-msg").textContent, /Mitbringsel-Kategorien/);
    assert.ok([...kategorien(w)].includes("Brot"), "die Änderung der anderen bleibt");
    assert.equal(w.eval(`demoEvents.find(e => e.id === "e-neu").place`), "Kita-Außengelände");
    assert.equal($("save").disabled, false);
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Trotzdem speichern überschreibt, danach fragt der Editor nicht wieder", async () => {
  const { s, w, $ } = await orga();
  try{
    await w.eval(`openEditor(events.find(e => e.id === "e-neu"))`);
    w.eval(`demoEvents.find(e => e.id === "e-neu").categories.push({ id:"brot", label:"Brot", target:2 })`);
    let fragen = 0;
    w.confirm = () => { fragen++; return true; };
    $("save").click();
    await warte(() => /Gespeichert/.test($("edit-msg").textContent), "gespeichert");
    assert.equal(fragen, 1);
    assert.ok(![...kategorien(w)].includes("Brot"), "bewusst überschrieben");
    // Eigene zweite Speicherung ist kein Konflikt
    $("e-place").value = "Turnhalle";
    $("edit-msg").textContent = "";
    $("save").click();
    await warte(() => /Gespeichert/.test($("edit-msg").textContent), "zweites Mal");
    assert.equal(fragen, 1);
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Ohne fremde Änderung keine Rückfrage", async () => {
  const { s, w, $ } = await orga();
  try{
    await w.eval(`openEditor(events.find(e => e.id === "e-neu"))`);
    w.confirm = () => { throw new Error("darf nicht fragen"); };
    $("e-place").value = "Turnhalle";
    $("save").click();
    await warte(() => /Gespeichert/.test($("edit-msg").textContent), "gespeichert");
    assert.equal(w.eval(`demoEvents.find(e => e.id === "e-neu").place`), "Turnhalle");
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Fremde Änderung an der Checkliste wird erkannt", async () => {
  const { s, w, $ } = await orga();
  try{
    await w.eval(`openEditor(events.find(e => e.id === "e-alt"))`);
    w.eval(`demoPlanning["e-alt"].checklist.push({ id:"c2", label:"Girlanden", who:"", due:"", done:false })`);
    let gefragt = "";
    w.confirm = text => { gefragt = text; return false; };
    $("save").click();
    await warte(() => /Nicht gespeichert/.test($("edit-msg").textContent), "Meldung");
    assert.match(gefragt, /Geändert: Checkliste\./);
    assert.equal(w.eval(`demoPlanning["e-alt"].checklist.length`), 2);
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Editor lädt die Veranstaltung frisch, auch wenn die Liste alt ist", async () => {
  const { s, w, $ } = await orga();
  try{
    // Jemand anderes speichert: neuer Stand in der Datenbank, die geladene Liste bleibt alt
    w.eval(`(() => { const e = demoEvents.find(e => e.id === "e-neu");
      e.categories = [...e.categories, { id:"brot", label:"Brot", target:2 }]; })()`);
    assert.ok(!w.eval(`events.find(e => e.id === "e-neu").categories.some(c => c.id === "brot")`));
    await w.eval(`handleCard("edit", "e-neu")`);
    assert.ok(w.eval(`readCats($("cats")).some(c => c.label === "Brot")`), "frischer Stand im Editor");
    w.confirm = () => { throw new Error("darf nicht fragen"); };
    $("save").click();
    await warte(() => /Gespeichert/.test($("edit-msg").textContent), "gespeichert");
    assert.ok([...kategorien(w)].includes("Brot"));
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

test("Haken in den To-dos lädt die Planung frisch und ändert nur diesen Punkt", async () => {
  const { s, w, $ } = await orga();
  try{
    w.eval(`demoPlanning["e-fs"] = { checklist:[
      { id:"c9", label:"Farbe kaufen", who:"Test", due:"3 Wochen vorher", done:false }], review:{} }`);
    await w.eval("renderCockpit()");
    const haken = $("cockpit").querySelector(".haken");
    assert.ok(haken, "Punkt steht in den To-dos");
    // Inzwischen ändert jemand im Editor Checkliste und Rückblick
    w.eval(`demoPlanning["e-fs"].checklist.push({ id:"c10", label:"Pinsel", who:"", due:"", done:false });
            demoPlanning["e-fs"].review = { notes:"neu" }`);
    haken.checked = true;
    haken.dispatchEvent(new w.Event("change", { bubbles:true }));
    await warte(() => w.eval(`demoPlanning["e-fs"].checklist[0].done`) === true, "abgehakt");
    assert.deepEqual([...w.eval(`demoPlanning["e-fs"].checklist.map(c => c.id)`)], ["c9", "c10"]);
    assert.equal(w.eval(`demoPlanning["e-fs"].review.notes`), "neu");
    assert.deepEqual(s.fehler, []);
  }finally{ s.schliessen(); }
});

/* Three Ravens College app (sample). Code allowed for the college app only: Paul, 6 Dec 2026 ("2b").
   Journal entries and voice notes are kept only on this phone (IndexedDB). Nothing is sent anywhere. */
(function () {
  "use strict";

  // ---- Works offline and lets Android install it as an app ----
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }

  // ---- One-tap install button (Android) ----
  var deferred = null;
  var installBox = document.getElementById("install");
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (installBox) installBox.hidden = false;
  });
  if (installBox) {
    installBox.querySelector("button").addEventListener("click", function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.finally(function () { deferred = null; installBox.hidden = true; });
    });
  }
  window.addEventListener("appinstalled", function () { if (installBox) installBox.hidden = true; });

  // ---- Journal ----
  var form = document.getElementById("journal-form");
  if (!form) return;

  var DB_NAME = "three-ravens-journal", STORE = "entries";
  function openDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE, { keyPath: "id" }); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function tx(mode, fn) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode), store = t.objectStore(STORE), out = fn(store);
        t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { reject(t.error); };
      });
    });
  }
  var allEntries = function () { return tx("readonly", function (s) { return s.getAll(); }); };
  var putEntry = function (e) { return tx("readwrite", function (s) { s.put(e); }); };
  var deleteEntry = function (id) { return tx("readwrite", function (s) { s.delete(id); }); };

  // Ask the phone to keep the journal safe from automatic clearing.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  var $ = function (id) { return document.getElementById(id); };
  var list = $("entries"), search = $("search"), status = $("status");
  var recBtn = $("rec"), recNote = $("rec-note"), saveBtn = $("save"), copyBtn = $("copy");
  var pendingAudio = null, recorder = null, chunks = [];

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function niceDate(d) {
    try { return new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric" }); }
    catch (e) { return d; }
  }
  function say(msg) { status.textContent = msg; status.hidden = !msg; }

  function render() {
    return allEntries().then(function (items) {
      var q = (search.value || "").toLowerCase().trim();
      items.sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); });
      if (q) items = items.filter(function (e) { return (e.title + " " + e.text + " " + e.kind).toLowerCase().indexOf(q) > -1; });
      list.innerHTML = "";
      if (!items.length) {
        list.innerHTML = '<div class="card entry"><p class="meta">' + (q ? "No entries match that search." : "No entries yet. Your journeys will appear here, newest first.") + "</p></div>";
        return;
      }
      items.forEach(function (e) {
        var card = document.createElement("details");
        card.className = "entry-card";
        card.innerHTML = "<summary>" + esc(e.title || e.kind) + '<span class="meta"> · ' + esc(niceDate(e.date)) + "</span></summary>" +
          '<div><p class="meta">' + esc(e.kind) + "</p>" +
          (e.text ? '<p class="entry-text">' + esc(e.text) + "</p>" : "") +
          (e.audio ? "<audio controls preload=\"none\"></audio>" : "") +
          '<button class="link-btn" type="button">Delete this entry</button></div>';
        if (e.audio) card.querySelector("audio").src = URL.createObjectURL(e.audio);
        card.querySelector(".link-btn").addEventListener("click", function () {
          if (confirm("Delete this entry? It can't be brought back.")) deleteEntry(e.id).then(render);
        });
        list.appendChild(card);
      });
    });
  }

  // Voice notes
  if (!(navigator.mediaDevices && window.MediaRecorder)) {
    recBtn.disabled = true; recNote.textContent = "Voice notes aren't available on this phone.";
  }
  recBtn.addEventListener("click", function () {
    if (recorder && recorder.state === "recording") { recorder.stop(); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = function (ev) { if (ev.data.size) chunks.push(ev.data); };
      recorder.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        pendingAudio = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        recBtn.textContent = "Record again";
        recNote.innerHTML = "Voice note ready. ";
        var a = document.createElement("audio"); a.controls = true; a.src = URL.createObjectURL(pendingAudio);
        recNote.appendChild(a);
      };
      recorder.start();
      recBtn.textContent = "Stop recording";
      recNote.textContent = "Recording…";
    }).catch(function () { recNote.textContent = "The phone didn't allow the microphone."; });
  });

  saveBtn.addEventListener("click", function () {
    var entry = {
      id: Date.now().toString(36),
      date: $("d").value || new Date().toISOString().slice(0, 10),
      kind: $("k").value, title: $("t").value.trim(), text: $("w").value.trim(),
      audio: pendingAudio
    };
    if (!entry.text && !entry.audio && !entry.title) { say("Write something or record a voice note first."); return; }
    putEntry(entry).then(function () {
      $("t").value = ""; $("w").value = ""; pendingAudio = null;
      recBtn.textContent = "Record a voice note"; recNote.textContent = "";
      say("Saved on this phone.");
      setTimeout(function () { say(""); }, 3000);
      return render();
    }).catch(function () { say("Sorry, that didn't save. Please try again."); });
  });

  search.addEventListener("input", render);

  // Save a copy: one file that opens in any browser, voice notes included.
  function blobToDataUrl(b) {
    return new Promise(function (resolve) { var r = new FileReader(); r.onload = function () { resolve(r.result); }; r.readAsDataURL(b); });
  }
  copyBtn.addEventListener("click", function () {
    allEntries().then(function (items) {
      items.sort(function (a, b) { return (a.date + a.id).localeCompare(b.date + b.id); });
      return Promise.all(items.map(function (e) {
        return (e.audio ? blobToDataUrl(e.audio) : Promise.resolve(null)).then(function (src) {
          return "<article><h2>" + esc(e.title || e.kind) + "</h2><p><i>" + esc(niceDate(e.date)) + " · " + esc(e.kind) + "</i></p>" +
            (e.text ? "<p>" + esc(e.text).replace(/\n/g, "<br>") + "</p>" : "") +
            (src ? '<audio controls src="' + src + '"></audio>' : "") + "</article>";
        });
      })).then(function (parts) {
        var html = '<!DOCTYPE html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
          "<title>My journey journal</title><style>body{font-family:Verdana,sans-serif;max-width:700px;margin:2em auto;padding:0 1em;line-height:1.6;color:#202020;background:#FFF8EB}h1,h2{color:#631900}article{border-top:1px solid #e6d3b5;padding-top:.5em}</style>" +
          "<h1>My journey journal</h1><p>Saved " + new Date().toLocaleDateString("en-GB") + ". " + parts.length + " entries.</p>" + parts.join("") + "</html>";
        var a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
        a.download = "My journey journal " + new Date().toISOString().slice(0, 10) + ".html";
        document.body.appendChild(a); a.click(); a.remove();
      });
    });
  });

  $("d").value = new Date().toISOString().slice(0, 10);
  render();
})();

/* Three Ravens College app. Code allowed for the college app only (Paul, 6 Dec 2026, "2b").
   Journal entries, voice notes and photos stay only on this phone (IndexedDB). Nothing from the journal is sent anywhere. */
(function () {
  "use strict";

  // ---- Settings ----
  var ONESIGNAL_APP_ID = "";            // filled in once the college's OneSignal account exists
  var SITE = "https://www.therapeutic-shamanism.co.uk";
  var API = SITE + "/wp-json/wp/v2";
  var PODCAST_PARENT = 122006;

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function plain(htmlText) {           // website titles arrive with HTML entities
    var d = document.createElement("textarea"); d.innerHTML = String(htmlText || "").replace(/<[^>]+>/g, ""); return d.value.trim();
  }
  function localISO(d) {               // today's date where the phone is, not in London or UTC
    d = d || new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function niceDate(iso) {
    try { return new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); }
    catch (e) { return iso; }
  }

  // Fetch JSON, keeping the last good copy so pages still show something without internet.
  function getJSON(url, key) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) { try { localStorage.setItem("cache:" + key, JSON.stringify(data)); } catch (e) {} return data; })
      .catch(function () { var c = localStorage.getItem("cache:" + key); if (c) return JSON.parse(c); throw new Error("offline"); });
  }

  // ---- Offline keeper (also carries notifications once they are set up) ----
  if ("serviceWorker" in navigator && !ONESIGNAL_APP_ID) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }

  // ---- One-tap install (Android) ----
  var deferred = null, installBox = $("install");
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; if (installBox) installBox.hidden = false; });
  if (installBox) installBox.querySelector("button").addEventListener("click", function () {
    if (!deferred) return;
    deferred.prompt(); deferred.userChoice.finally(function () { deferred = null; installBox.hidden = true; });
  });
  window.addEventListener("appinstalled", function () { if (installBox) installBox.hidden = true; });

  // ---- News, blogs and podcast from the college website ----
  function picture(post) {
    try {
      var m = post._embedded["wp:featuredmedia"][0], s = m.media_details && m.media_details.sizes;
      return (s && (s.medium_large || s.large || s.medium) || m).source_url;
    } catch (e) { return ""; }
  }
  function loadPosts() {
    var q = "?per_page=6&_embed=wp:featuredmedia";
    return Promise.all([
      getJSON(API + "/news" + q, "news").catch(function () { return []; }),
      getJSON(API + "/blog" + q, "blog").catch(function () { return []; })
    ]).then(function (res) {
      var all = [];
      res[0].forEach(function (p) { all.push({ kind: "News", title: plain(p.title.rendered), link: p.link, date: p.date, img: picture(p) }); });
      res[1].forEach(function (p) { all.push({ kind: "Blog", title: plain(p.title.rendered), link: p.link, date: p.date, img: picture(p) }); });
      all.sort(function (a, b) { return b.date.localeCompare(a.date); });
      return all;
    });
  }
  var feedHome = $("feed-home"), feedList = $("feed-list");
  if (feedHome || feedList) loadPosts().then(function (posts) {
    if (feedHome) {
      var n = +feedHome.dataset.count || 5;
      feedHome.innerHTML = posts.slice(0, n).map(function (p, i) {
        return '<a class="tile' + (i === 0 ? " wide" : "") + '" target="_blank" rel="noopener" href="' + esc(p.link) + '"' +
          (p.img ? ' style="background-image:url(\'' + esc(p.img) + '\')"' : "") + '><span><small>' + p.kind + " · " + esc(niceDate(p.date)) + "</small>" + esc(p.title) + "</span></a>";
      }).join("") || '<p class="muted">Nothing to show just now.</p>';
    }
    if (feedList) {
      feedList.innerHTML = posts.map(function (p) {
        return '<li><a target="_blank" rel="noopener" href="' + esc(p.link) + '"><span><b>' + esc(p.title) + "</b><span>" + p.kind + " · " + esc(niceDate(p.date)) + "</span></span></a></li>";
      }).join("");
    }
  }).catch(function () {
    if (feedHome) feedHome.innerHTML = '<p class="muted">Couldn\'t load the latest news. Check your internet connection.</p>';
  });

  var podcast = $("podcast-list");
  if (podcast) getJSON(API + "/pages?parent=" + PODCAST_PARENT + "&per_page=20&orderby=date&order=desc&_fields=title,link,date", "podcast")
    .then(function (pages) {
      var eps = pages.filter(function (p) { return /^episode/i.test(plain(p.title.rendered)); });
      podcast.innerHTML = eps.map(function (p) {
        return '<li><a target="_blank" rel="noopener" href="' + esc(p.link) + '"><span><b>' + esc(plain(p.title.rendered)) + "</b><span>This Wild and Precious Life · " + esc(niceDate(p.date)) + "</span></span></a></li>";
      }).join("") || '<li><a href="' + SITE + '/podcast/" target="_blank" rel="noopener"><span><b>The podcast page</b></span></a></li>';
    }).catch(function () {});

  // ---- Courses that can be booked (copied from the college shop every few hours) ----
  function stone(c, first) {
    var when = c.start && c.start !== "9999-99" ? new Date(c.start + "-01T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "Start any time";
    return '<div class="stone' + (first ? " first" : "") + '"><span class="meta">' + esc(when) + "</span><b>" + esc(c.name) + '</b><span class="price">' + esc(c.price) +
      '</span><br><a class="book" target="_blank" rel="noopener" href="' + esc(c.url) + '">Book now</a></div>';
  }
  var coursesHome = $("courses-home"), coursesAll = $("courses-all");
  if (coursesHome || coursesAll) getJSON("data/courses.json", "courses").then(function (d) {
    var list = d.courses || [];
    if (coursesHome) coursesHome.innerHTML = list.filter(function (c) { return c.start !== "9999-99"; })
      .slice(0, +coursesHome.dataset.count || 3).map(function (c, i) { return stone(c, i === 0); }).join("");
    if (coursesAll) {
      coursesAll.innerHTML = list.map(function (c, i) { return stone(c, i === 0); }).join("") || '<p class="muted">No courses open for booking just now.</p>';
      if ($("courses-updated") && d.updated) $("courses-updated").textContent = "Course list last checked " + niceDate(d.updated.slice(0, 10)) + ".";
    }
  }).catch(function () {
    [coursesHome, coursesAll].forEach(function (el) { if (el) el.innerHTML = '<p class="muted">Couldn\'t load the course list. Check your internet connection.</p>'; });
  });

  // ---- Notifications (OneSignal) ----
  if (ONESIGNAL_APP_ID) {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    var s = document.createElement("script"); s.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js"; s.defer = true; document.head.appendChild(s);
    var base = location.pathname.replace(/[^/]*$/, "");          // e.g. /college-app-sample/
    window.OneSignalDeferred.push(function (OneSignal) {
      return OneSignal.init({
        appId: ONESIGNAL_APP_ID,
        serviceWorkerPath: base.replace(/^\//, "") + "sw.js",
        serviceWorkerParam: { scope: base },
        notifyButton: { enable: false }, autoPrompt: false
      }).then(function () { setUpAlertsPage(OneSignal); });
    });
  }
  function setUpAlertsPage(OneSignal) {
    if (!$("push-on")) return;
    $("push-off").hidden = true; $("push-on").hidden = false;
    var state = $("push-state"), allow = $("push-allow"), topics = $("topics");
    function show() {
      var on = OneSignal.Notifications.permission && OneSignal.User.PushSubscription.optedIn;
      state.textContent = on ? "Notifications are on for this phone." : "Notifications are off on this phone.";
      allow.textContent = on ? "Turn off notifications" : "Turn on notifications";
      topics.hidden = !on;
    }
    allow.addEventListener("click", function () {
      if (OneSignal.Notifications.permission && OneSignal.User.PushSubscription.optedIn) {
        OneSignal.User.PushSubscription.optOut().then(show);
      } else {
        OneSignal.Notifications.requestPermission().then(function () {
          return OneSignal.User.PushSubscription.optIn();
        }).then(function () { saveTopics(); show(); });
      }
    });
    var saved = JSON.parse(localStorage.getItem("topics") || "null");
    if (saved) Array.prototype.forEach.call(topics.elements, function (el) { if (el.name in saved) el.checked = saved[el.name]; });
    function saveTopics() {
      var tags = {}, keep = {};
      Array.prototype.forEach.call(topics.elements, function (el) { if (el.name) { tags[el.name] = el.checked ? "1" : "0"; keep[el.name] = el.checked; } });
      localStorage.setItem("topics", JSON.stringify(keep));
      return OneSignal.User.addTags(tags);
    }
    topics.addEventListener("change", saveTopics);
    OneSignal.Notifications.addEventListener("permissionChange", show);
    show();
  }

  // ---- Journal ----
  var form = $("journal-form");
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
        var t = db.transaction(STORE, mode), out = fn(t.objectStore(STORE));
        t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { reject(t.error); };
      });
    });
  }
  var allEntries = function () { return tx("readonly", function (s) { return s.getAll(); }); };
  var putEntry = function (e) { return tx("readwrite", function (s) { s.put(e); }); };
  var deleteEntry = function (id) { return tx("readwrite", function (s) { s.delete(id); }); };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  var list = $("entries"), search = $("search"), status = $("status");
  var recBtn = $("rec"), recNote = $("rec-note"), saveBtn = $("save"), copyBtn = $("copy"), photoIn = $("ph"), thumbs = $("ph-thumbs");
  var pendingAudio = null, recorder = null, chunks = [], pendingPhotos = [];
  function say(msg) { status.textContent = msg; status.hidden = !msg; }

  function render() {
    return allEntries().then(function (items) {
      var q = (search.value || "").toLowerCase().trim();
      items.sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); });
      if (q) items = items.filter(function (e) { return (e.title + " " + e.text + " " + e.kind).toLowerCase().indexOf(q) > -1; });
      list.innerHTML = "";
      if (!items.length) {
        list.innerHTML = '<p class="muted">' + (q ? "No entries match that search." : "No entries yet. Your journeys will appear here, newest first.") + "</p>";
        return;
      }
      items.forEach(function (e) {
        var card = document.createElement("details");
        card.className = "entry-card";
        card.innerHTML = "<summary>" + esc(e.title || e.kind) + '<span class="meta"> · ' + esc(niceDate(e.date)) + "</span></summary>" +
          '<div><p class="meta">' + esc(e.kind) + "</p>" + (e.text ? '<p class="entry-text">' + esc(e.text) + "</p>" : "") +
          (e.audio ? '<audio controls preload="none"></audio>' : "") + '<div class="pics"></div>' +
          '<button class="link-btn" type="button">Delete this entry</button></div>';
        if (e.audio) card.querySelector("audio").src = URL.createObjectURL(e.audio);
        (e.photos || []).forEach(function (b) { var im = document.createElement("img"); im.alt = "Photo of a drawing"; im.src = URL.createObjectURL(b); card.querySelector(".pics").appendChild(im); });
        card.querySelector(".link-btn").addEventListener("click", function () {
          if (confirm("Delete this entry? It can't be brought back.")) deleteEntry(e.id).then(render);
        });
        list.appendChild(card);
      });
    });
  }

  // Voice notes
  if (!(navigator.mediaDevices && window.MediaRecorder)) { recBtn.disabled = true; recNote.textContent = "Voice notes aren't available on this phone."; }
  recBtn.addEventListener("click", function () {
    if (recorder && recorder.state === "recording") { recorder.stop(); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      chunks = []; recorder = new MediaRecorder(stream);
      recorder.ondataavailable = function (ev) { if (ev.data.size) chunks.push(ev.data); };
      recorder.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        pendingAudio = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        recBtn.textContent = "Record again"; recNote.textContent = "Voice note ready. ";
        var a = document.createElement("audio"); a.controls = true; a.src = URL.createObjectURL(pendingAudio); recNote.appendChild(a);
      };
      recorder.start(); recBtn.textContent = "Stop recording"; recNote.textContent = "Recording…";
    }).catch(function () { recNote.textContent = "The phone didn't allow the microphone."; });
  });

  // Photos of drawings (shrunk a little so the journal doesn't fill the phone)
  function shrink(file) {
    return new Promise(function (resolve) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 1600, r = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { resolve(b || file); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { resolve(file); };
      img.src = url;
    });
  }
  photoIn.addEventListener("change", function () {
    Promise.all(Array.prototype.map.call(photoIn.files, shrink)).then(function (blobs) {
      pendingPhotos = pendingPhotos.concat(blobs); photoIn.value = "";
      thumbs.innerHTML = ""; pendingPhotos.forEach(function (b) { var im = document.createElement("img"); im.alt = ""; im.src = URL.createObjectURL(b); thumbs.appendChild(im); });
    });
  });

  saveBtn.addEventListener("click", function () {
    var entry = { id: Date.now().toString(36), date: $("d").value || localISO(), kind: $("k").value,
                  title: $("t").value.trim(), text: $("w").value.trim(), audio: pendingAudio, photos: pendingPhotos };
    if (!entry.text && !entry.audio && !entry.title && !entry.photos.length) { say("Write something, record a voice note or add a photo first."); return; }
    putEntry(entry).then(function () {
      $("t").value = ""; $("w").value = ""; pendingAudio = null; pendingPhotos = []; thumbs.innerHTML = "";
      recBtn.textContent = "Record a voice note"; recNote.textContent = "";
      say("Saved on this phone."); setTimeout(function () { say(""); }, 3000);
      return render();
    }).catch(function () { say("Sorry, that didn't save. Please try again."); });
  });
  search.addEventListener("input", render);

  // Save a copy: one file that opens in a web browser, voice notes and photos included.
  function toDataUrl(b) { return new Promise(function (resolve) { var r = new FileReader(); r.onload = function () { resolve(r.result); }; r.readAsDataURL(b); }); }
  copyBtn.addEventListener("click", function () {
    allEntries().then(function (items) {
      items.sort(function (a, b) { return (a.date + a.id).localeCompare(b.date + b.id); });
      return Promise.all(items.map(function (e) {
        return Promise.all([e.audio ? toDataUrl(e.audio) : null].concat((e.photos || []).map(toDataUrl))).then(function (srcs) {
          var audio = srcs[0], pics = srcs.slice(1);
          return "<article><h2>" + esc(e.title || e.kind) + "</h2><p><i>" + esc(niceDate(e.date)) + " · " + esc(e.kind) + "</i></p>" +
            (e.text ? "<p>" + esc(e.text).replace(/\n/g, "<br>") + "</p>" : "") + (audio ? '<audio controls src="' + audio + '"></audio>' : "") +
            pics.map(function (p) { return '<img alt="Photo of a drawing" src="' + p + '">'; }).join("") + "</article>";
        });
      })).then(function (parts) {
        var html = '<!DOCTYPE html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
          "<title>My journey journal</title><style>body{font-family:Verdana,sans-serif;max-width:700px;margin:2em auto;padding:0 1em;line-height:1.6;color:#202020;background:#FFF8EB}h1,h2{color:#631900}article{border-top:1px solid #e6d3b5;padding-top:.5em}img{max-width:100%}</style>" +
          "<h1>My journey journal</h1><p>Saved " + esc(niceDate(localISO())) + ". " + parts.length + " entries.</p>" + parts.join("") + "</html>";
        var a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
        a.download = "My journey journal " + localISO() + ".html";
        document.body.appendChild(a); a.click(); a.remove();
      });
    });
  });

  $("d").value = localISO();
  render();
})();

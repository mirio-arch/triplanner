/* Triplanner — bağımsız sürüm: Supabase ile giriş, eşitleme, paylaşım ve fotoğraflar.
   Uygulama kodu (app-*.js) Claude içindeki sürümle aynıdır; window.TPB varsa bu katmanı kullanır. */
(function(){
"use strict";
var h = React.createElement;
var cfg = window.TP_CONFIG || {};
var ready = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase && window.supabase.createClient);
var sb = ready ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
  auth: {flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "triplanner-auth"}
}) : null;

var B = window.TPB = {ready: ready, loaded: false, session: null, client: sb};
var listeners = [];
function emit(){ listeners.forEach(function(f){ f(); }); }
function A(){ return window.TPA; }
function rerender(){ var a = A(); if(a && a.render) a.render(); }
function uid(){ return B.session ? B.session.user.id : null; }
function myEmail(){ return B.session ? String(B.session.user.email || "").toLowerCase() : ""; }

/* ---------- Oturum ---------- */
var LS_TRIPS = "triplanner-v3", LS_PENDING = "triplanner-pending", LS_UID = "triplanner-uid", LS_SIGNED = "triplanner-signed", LS_INVITE = "triplanner-invite";

/* ---------- Davet linki: #davet-<anahtar> ---------- */
function takeInvite(){
  var m = /^#davet-([A-Za-z0-9]{20,64})$/.exec(location.hash || "");
  if(!m) return false;
  try{ localStorage.setItem(LS_INVITE, m[1]); }catch(e){}
  try{ history.replaceState(null, "", location.pathname + location.search + "#home"); }catch(e){}
  return true;
}
takeInvite();
B.pendingInvite = function(){ try{ return localStorage.getItem(LS_INVITE) || ""; }catch(e){ return ""; } };
function joinPending(){
  var tok = B.pendingInvite(); if(!tok || !sb || !B.session) return;
  try{ localStorage.removeItem(LS_INVITE); }catch(e){}
  sb.rpc("join_trip", {tok: tok}).then(function(r){
    var a = A();
    if(r.error || !r.data){ if(a && a.flash) a.flash(r.error && r.error.code === "PGRST202" ? "Davetler henüz açık değil." : "Bu davet linki geçersiz ya da süresi dolmuş."); return; }
    B.joinedTrip = r.data;
    if(dbInst) dbInst.refresh(); else openJoined();
  }, function(){ var a = A(); if(a && a.flash) a.flash("Davet açılamadı. Bağlantını kontrol et."); });
}
/* katılınan gezi yüklenince açılır */
function openJoined(){
  var id = B.joinedTrip, a = A(); if(!id || !a) return;
  setTimeout(function(){
    var t = a.S.app.trips[id]; if(!t) return;
    B.joinedTrip = null; a.go("tarihler", "", id); if(a.flash) a.flash("“" + t.name + "” gezisine katıldın.");
  }, 0);
}
window.addEventListener("hashchange", function(){ if(takeInvite()) joinPending(); });
function clearLocal(){ [LS_TRIPS, LS_PENDING, LS_UID, LS_SIGNED].forEach(function(k){ try{ localStorage.removeItem(k); }catch(e){} }); }
function adoptSession(s){
  var had = !!B.session;
  B.session = s || null;
  if(s){
    var prev = null; try{ prev = localStorage.getItem(LS_UID); }catch(e){}
    if(prev && prev !== s.user.id){
      /* bu cihazda başka biri oturum açmıştı: onun gezileri ekranda kalmasın */
      clearLocal();
      var a = A(); if(a){ a.S.app = {order: [], trips: {}}; a.S.cur = null; }
    }
    try{ localStorage.setItem(LS_UID, s.user.id); }catch(e){}
    if(location.search && /[?&](code|error)=/.test(location.search)){
      try{ history.replaceState(null, "", location.pathname + location.hash); }catch(e){}
    }
  }
  if(!!B.session !== had) emit();
}
/* iPhone uygulaması (Capacitor): Google girişi Apple'ın güvenli giriş penceresinde; dönüş triplanner://login ile */
var NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
B.native = NATIVE;
function nat(method, opts){ return window.Capacitor.nativePromise("TriplannerNative", method, opts || {}); }
B.signIn = function(){
  if(!sb) return Promise.reject(new Error("Kurulum eksik"));
  if(NATIVE){
    return sb.auth.signInWithOAuth({provider: "google", options: {redirectTo: "triplanner://login", skipBrowserRedirect: true, queryParams: {prompt: "select_account"}}})
      .then(function(r){ if(r.error) throw r.error; return nat("auth", {url: r.data.url, scheme: "triplanner"}); })
      .then(function(res){
        var u = new URL(String(res && res.url || "").replace(/^triplanner:\/\//, "https://triplanner.app/"));
        var code = u.searchParams.get("code"), bad = u.searchParams.get("error_description") || u.searchParams.get("error");
        if(bad) throw new Error(bad);
        if(!code) throw new Error("Giriş tamamlanmadı");
        return sb.auth.exchangeCodeForSession(code).then(function(r){ if(r.error) throw r.error; });
      }, function(e){ if(e && (e.code === "cancel" || e.message === "cancel")) return; throw e; });
  }
  return sb.auth.signInWithOAuth({provider: "google", options: {redirectTo: location.origin + location.pathname, queryParams: {prompt: "select_account"}}})
    .then(function(r){ if(r.error) throw r.error; });
};
/* widget'a dokununca: triplanner://trip/<gezi>/<sayfa> */
if(NATIVE && window.Capacitor.addListener) window.Capacitor.addListener("App", "appUrlOpen", function(ev){
  var m = /^triplanner:\/\/trip\/([A-Za-z0-9]{1,40})(?:\/([a-z]+))?/.exec(ev && ev.url || "");
  if(m) location.hash = "#" + m[1] + "-" + (m[2] || "tarihler");
});
B.signOut = function(){
  var done = function(){ clearLocal(); location.replace(location.pathname); };
  if(!sb){ done(); return; }
  var out = function(){ sb.auth.signOut().then(done, done); };
  /* çıkış yapınca bu cihaza bildirim gelmesin; uygulamada widget da boşalsın */
  var off = B.push && B.push.supported() ? B.push.disable() : Promise.resolve();
  if(NATIVE){ try{ localStorage.removeItem("triplanner-widget-tok"); localStorage.removeItem("triplanner-widget-cover"); }catch(e){} off = Promise.all([off, nat("clearWidget").catch(function(){})]); }
  Promise.race([off, new Promise(function(r){ setTimeout(r, 2500); })]).then(out, out);
};
B.start = function(onIn){
  if(!sb){ emit(); return; }
  var started = false;
  function go(){ if(B.session && !started){ started = true; joinPending(); onIn(); } }
  sb.auth.onAuthStateChange(function(ev, s){
    /* Supabase bu geri çağrıda başka istek beklenmesini istemez; işi bir sonraki tura bırak */
    setTimeout(function(){ adoptSession(s); go(); }, 0);
  });
  sb.auth.getSession().then(function(r){ adoptSession(r.data && r.data.session); B.checked = true; emit(); go(); }, function(){ B.checked = true; emit(); });
  /* Android'de Google girişi ayrı bir pencerede bitebilir: uygulamaya dönünce oturumu yeniden oku */
  document.addEventListener("visibilitychange", function(){
    if(document.visibilityState === "visible" && !B.session) sb.auth.getSession().then(function(r){ adoptSession(r.data && r.data.session); go(); });
  });
};

/* ---------- Veritabanı: uygulamanın beklediği belge arayüzü ---------- */
var owners = {};          /* gezi id -> {owner, email} */
B.ownerOf = function(id){ return owners[id] || null; };
B.isOwner = function(id){ var o = owners[id]; return !o || o.owner === uid(); };
function mapErr(e){
  var c = e && e.code, err = new Error(e && e.message || "Hata");
  if(c === "42501" || c === "PGRST301" || c === "23505") err.code = "permission_denied";
  else if(c === "53400" || c === "54000") err.code = "quota_exceeded";
  else if(e && (e.name === "TypeError" || /fetch|network/i.test(e.message || ""))) err.code = "unavailable";
  return err;
}
function makeDb(){
  var subs = [], timer = null, chan = null, inflight = false, again = false;
  function fetchAll(){
    if(inflight){ again = true; return; }
    inflight = true;
    sb.from("trips").select("id,data,sort,owner,owner_email").then(function(r){
      inflight = false;
      if(r.error){ if(again){ again = false; fetchAll(); } return; }
      owners = {};
      var docs = (r.data || []).map(function(row){
        owners[row.id] = {owner: row.owner, email: row.owner_email};
        return {id: row.id, data: function(){ return {trip: row.data, order: row.sort}; }};
      });
      var first = !B.loaded; B.loaded = true;
      subs.forEach(function(s){ s({metadata: {fromCache: false}, docs: docs}); });
      if(first){ var a = A(); if(a && a.route) a.route(); }
      rerender();
      clearTimeout(B._wcov); B._wcov = setTimeout(function(){ if(!B.widget) return; if(NATIVE) B.widget.native(); else B.widget.syncCover(false); }, 2500);
      if(B.joinedTrip) openJoined();
      if(B.openChatFor) openChatTarget();
      if(first) setTimeout(function(){ if(!B.joinedTrip && !B.openChatFor) B.maybeAskPush(); }, 1500);
      if(again){ again = false; fetchAll(); }
    }, function(){ inflight = false; });
  }
  function soon(){ clearTimeout(timer); timer = setTimeout(fetchAll, 300); }
  function listen(){
    if(chan) return;
    chan = sb.channel("triplanner")
      .on("postgres_changes", {event: "*", schema: "public", table: "trips"}, soon)
      .on("postgres_changes", {event: "*", schema: "public", table: "trip_members"}, soon)
      .subscribe();
    document.addEventListener("visibilitychange", function(){ if(document.visibilityState === "visible") soon(); });
    window.addEventListener("online", soon);
    setInterval(function(){ if(document.visibilityState === "visible") fetchAll(); }, 60000);
  }
  function tripDoc(id){
    return {
      set: function(v){
        var row = {data: v.trip, sort: typeof v.order === "number" ? v.order : 999, updated_at: v.updatedAt || new Date().toISOString()};
        return sb.from("trips").update(row).eq("id", id).select("id").then(function(r){
          if(r.error) throw mapErr(r.error);
          if(r.data && r.data.length) return;
          return sb.from("trips").insert(Object.assign({id: id}, row)).then(function(r2){
            if(r2.error) throw mapErr(r2.error);
            owners[id] = {owner: uid(), email: myEmail()};
          });
        }, function(e){ throw mapErr(e); });
      },
      delete: function(){
        /* sahibi değilsen gezi silinmez: sadece paylaşımdan çıkarsın */
        var q = B.isOwner(id) ? sb.from("trips").delete().eq("id", id) : sb.from("trip_members").delete().eq("trip_id", id).eq("email", myEmail());
        return q.then(function(r){ if(r.error) throw mapErr(r.error); delete owners[id]; }, function(e){ throw mapErr(e); });
      }
    };
  }
  return {
    refresh: fetchAll,
    doc: function(path){
      if(path === "meta/app") return {
        onSnapshot: function(cb){ setTimeout(function(){ cb({exists: true, data: function(){ return {initialized: true}; }}); }, 0); return function(){}; },
        set: function(){ return Promise.resolve(); }
      };
      return tripDoc(path.split("/")[1]);
    },
    collection: function(){
      return {onSnapshot: function(cb){ subs.push(cb); listen(); fetchAll(); return function(){ subs = subs.filter(function(x){ return x !== cb; }); }; }};
    }
  };
}
var dbInst = null;
B.db = function(){ if(!sb || !B.session) return Promise.resolve(null); dbInst = dbInst || makeDb(); return Promise.resolve(dbInst); };

/* ---------- Fotoğraflar: özel depo, imzalı adresler ---------- */
var signed = {}; try{ signed = JSON.parse(localStorage.getItem(LS_SIGNED) || "{}") || {}; }catch(e){ signed = {}; }
var local = {}, queue = {}, qTimer = null;
var BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
var WEEK = 7 * 24 * 3600;
function saveSigned(){ try{ localStorage.setItem(LS_SIGNED, JSON.stringify(signed)); }catch(e){} }
function flushQueue(){
  qTimer = null;
  var ids = Object.keys(queue); queue = {};
  if(!ids.length || !sb || !B.session) return;
  sb.storage.from("photos").createSignedUrls(ids, WEEK).then(function(r){
    if(r.error || !r.data) return;
    var until = Date.now() + (WEEK - 3600) * 1000;
    r.data.forEach(function(x){ if(x.signedUrl && x.path) signed[x.path] = {u: x.signedUrl, e: until}; });
    saveSigned(); rerender();
  });
}
B.photoUrl = function(asset){
  if(local[asset]) return local[asset];
  var s = signed[asset];
  if(s && s.e > Date.now()) return s.u;
  queue[asset] = true;
  if(!qTimer) qTimer = setTimeout(flushQueue, 30);
  return s ? s.u : BLANK;
};
function newId(){
  if(window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}
B.assets = {
  upload: function(blob){
    if(!sb || !B.session) return Promise.reject(new Error("Oturum yok"));
    var id = newId();
    return sb.storage.from("photos").upload(id, blob, {contentType: blob.type || "image/jpeg", upsert: false, cacheControl: "31536000"}).then(function(r){
      if(r.error) throw r.error;
      try{ local[id] = URL.createObjectURL(blob); }catch(e){}
      return {id: id, url: local[id] || ""};
    });
  }
};

/* ---------- Profil fotoğrafı: hazır avatar ya da yüklenen fotoğraf; seçim hesabın profil bilgisinde ---------- */
B.setPic = function(o){
  if(!sb || !B.session) return Promise.reject(new Error("Oturum yok"));
  o = o || {};
  return sb.auth.updateUser({data: {tp_avatar: o.photo ? "photo" : (o.avatar || null), tp_photo: o.photo || null}}).then(function(r){
    if(r.error) throw r.error;
    if(r.data && r.data.user && B.session) B.session = Object.assign({}, B.session, {user: r.data.user});
    rerender();
  });
};

/* ---------- Gezi sohbeti ---------- */
var chats = {};   /* gezi id -> {list, state, chan} */
function chatOf(id){ return chats[id] || (chats[id] = {list: [], state: "idle", chan: null, timer: null}); }
function mapMsg(r){ return {id: r.id, by: r.author, byName: r.author_name, body: r.body, refs: Array.isArray(r.refs) ? r.refs : [], at: r.created_at}; }
function chatLoad(id){
  var c = chatOf(id); if(!sb || !B.session) return;
  if(c.state === "loading") return; c.state = c.list.length ? c.state : "loading";
  sb.from("trip_messages").select("id,author,author_name,body,refs,created_at").eq("trip_id", id).order("created_at", {ascending: false}).limit(200).then(function(r){
    if(r.error){ c.state = /relation|does not exist|42P01|PGRST205/i.test((r.error.message || "") + (r.error.code || "")) ? "missing" : "error"; rerender(); return; }
    c.list = (r.data || []).map(mapMsg).reverse(); c.state = "ready"; rerender();
  }, function(){ c.state = "error"; rerender(); });
}
B.chat = {
  available: function(){ return !!(sb && B.session); },
  get: function(id){ return chatOf(id); },
  watch: function(id){
    var c = chatOf(id); if(!sb || !B.session || c.chan) return;
    chatLoad(id);
    c.chan = sb.channel("chat-" + id)
      .on("postgres_changes", {event: "*", schema: "public", table: "trip_messages", filter: "trip_id=eq." + id}, function(){ clearTimeout(c.timer); c.timer = setTimeout(function(){ chatLoad(id); }, 200); })
      .subscribe();
    document.addEventListener("visibilitychange", function(){ if(document.visibilityState === "visible") chatLoad(id); });
  },
  refresh: chatLoad,
  send: function(id, body, refs){
    var w = A() && A().who ? A().who() : {name: ""};
    var c = chatOf(id), tmp = {id: "tmp" + Date.now(), by: uid(), byName: w.name, body: body, refs: refs || [], at: new Date().toISOString(), pending: true};
    c.list = c.list.concat([tmp]); rerender();
    return sb.from("trip_messages").insert({trip_id: id, author_name: (w.name || "").slice(0, 40), body: body, refs: refs || []}).then(function(r){
      if(r.error){ c.list = c.list.filter(function(m){ return m !== tmp; }); rerender(); throw mapErr(r.error); }
      chatLoad(id);
    });
  },
  remove: function(id, mid){
    var c = chatOf(id); c.list = c.list.filter(function(m){ return m.id !== mid; }); rerender();
    return sb.from("trip_messages").delete().eq("id", mid).then(function(){ chatLoad(id); });
  }
};

/* ---------- Yedek ---------- */
function download(name, text){
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], {type: "application/json"}));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
B.exportAll = function(){
  var a = A(), app = a.S.app, d = new Date();
  var stamp = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  download("triplanner-yedek-" + stamp + ".json", JSON.stringify({kind: "triplanner", version: 1, order: app.order, trips: app.trips}, null, 1));
};
B.importFile = function(file){
  var a = A(), D = window.TPD;
  return file.text().then(function(text){
    var raw = JSON.parse(text), list = [];
    if(raw && raw.trips && typeof raw.trips === "object"){
      var order = Array.isArray(raw.order) ? raw.order : Object.keys(raw.trips);
      order.forEach(function(k){ if(raw.trips[k]) list.push(raw.trips[k]); });
    } else if(raw && raw.days) list.push(raw);
    var n = 0, firstId = null;
    list.slice(0, 20).forEach(function(r){
      var id = D.uid("t"), t = D.normalizeTrip(r, id); if(!t) return;
      t.id = id; a.S.app.trips[id] = t; a.S.app.order.push(id); a.sync.markCreated(id); a.commit(id); n++; firstId = firstId || id;
    });
    if(!n) throw new Error("Bu dosyada gezi bulunamadı.");
    a.S.dialog = null; a.go("tarihler", "", firstId);
    a.flash(n === 1 ? "Gezi yedekten yüklendi." : n + " gezi yedekten yüklendi.");
    return n;
  });
};

/* ---------- Arayüz parçaları ---------- */
function T(){ return window.Triplanner; }
function viewTheme(){
  var v = {}; try{ v = JSON.parse(localStorage.getItem("triplanner-v4-view") || "{}") || {}; }catch(e){}
  if(v._theme) return v._theme;
  return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/* Oturum açılmadan uygulama gösterilmez */
B.Gate = function(p){
  var st = React.useState(0);
  React.useEffect(function(){ var f = function(){ st[1](function(n){ return n + 1; }); }; listeners.push(f); return function(){ listeners = listeners.filter(function(x){ return x !== f; }); }; }, []);
  if(B.session) return p.children;
  return h(Login, {checking: ready && !B.checked});
};
function Login(p){
  var t = T(), err = React.useState(""), busy = React.useState(false);
  var params = new URLSearchParams(location.search), urlErr = params.get("error_description");
  function go(){
    busy[1](true); err[1]("");
    B.signIn().catch(function(e){ busy[1](false); err[1]("Giriş başlatılamadı: " + (e && e.message || "bilinmeyen hata")); });
  }
  return h("div", {"data-theme": viewTheme(), className: "app-root"},
    h("div", {className: "tp-shell tpb-login"},
      h("div", {className: "tpb-login__card"},
        A() && A().LogoMark ? h(A().LogoMark, {size: 72, className: "tpb-login__logo"}) : h(t.Logo, {variant: "plain"}),
        h("h1", {className: "page-title tpb-login__title"}, "Triplanner"),
        h("p", {className: "body app-muted tpb-login__text"}, "Gezilerini gün gün planla, yol arkadaşlarınla birlikte düzenle."),
        B.pendingInvite() ? h("p", {className: "body-sm tpb-login__invite"}, "Bir geziye davet edildin. Google ile giriş yapınca gezi açılır.") : null,
        !ready ? h("p", {className: "body-sm tpb-login__warn"}, "Kurulum bitmedi: config.js dosyasına Supabase adresi ve anahtarı yazılmalı.")
        : p.checking ? h("p", {className: "body app-muted"}, "Oturum kontrol ediliyor…")
        : h(t.Button, {variant: "primary", icon: "user", full: true, onClick: go, disabled: busy[0]}, busy[0] ? "Google'a yönlendiriliyor…" : "Google ile giriş yap"),
        err[0] || urlErr ? h("p", {className: "body-sm tpb-login__warn", role: "alert"}, err[0] || ("Giriş tamamlanamadı: " + urlErr)) : null,
        h("p", {className: "body-sm app-muted tpb-login__fine"}, "Sadece adın ve e-postan alınır. E-postan, gezini seninle paylaşanlar için kullanılır."),
        h("p", {className: "body-sm app-muted tpb-login__fine"}, h("a", {href: "gizlilik.html", className: "tp-link"}, "Gizlilik"), " ", h("a", {href: "kosullar.html", className: "tp-link"}, "Kullanım koşulları")))));
}

/* Hesap: giriş bilgisi, çıkış, yedek */
B.firstName = function(){
  var m = B.session && B.session.user.user_metadata || {};
  var n = String(m.given_name || m.full_name || m.name || "").trim().split(/\s+/)[0] || "";
  return n.length > 24 ? "" : n;
};
B.Account = function(p){
  var t = T(), fileRef = React.useRef(null), msg = React.useState("");
  if(!B.session) return null;
  var a = A(), hasTrips = a && a.S.app.order.length > 0, compact = p && p.compact;
  return h("div", {className: "tpb-account" + (compact ? " tpb-account--compact" : "")},
    h("p", {className: "body-sm app-muted", style: {margin: 0}}, "Giriş: " + (B.session.user.email || "")),
    h("div", {className: "app-row", style: {flexWrap: "wrap", gap: "var(--space-2)"}},
      hasTrips ? h(t.Button, {variant: "ghost", size: "sm", icon: "copy", onClick: B.exportAll}, "Yedeği indir") : null,
      h(t.Button, {variant: "ghost", size: "sm", icon: "refresh", onClick: function(){ fileRef.current && fileRef.current.click(); }}, "Yedekten yükle"),
      h(t.Button, {variant: "ghost", size: "sm", icon: "lock", onClick: B.signOut}, "Çıkış yap")),
    h("input", {ref: fileRef, type: "file", accept: "application/json,.json", className: "tp-sr", "aria-label": "Yedek dosyası", onChange: function(e){
      var f = e.target.files && e.target.files[0]; e.target.value = ""; if(!f) return;
      B.importFile(f).catch(function(x){ msg[1](x && x.message && !/JSON/.test(x.message) ? x.message : "Bu dosya okunamadı."); });
    }}),
    msg[0] ? h("p", {className: "body-sm tpb-login__warn", role: "alert", style: {margin: 0}}, msg[0]) : null);
};

/* ---------- Telefona bildirim (Web Push) ---------- */
var PUSH_URL = cfg.supabaseUrl ? String(cfg.supabaseUrl).replace(/\/$/, "") + "/functions/v1/push" : "", pushKey = null;
function fromB64u(s){ var p = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4), b = atob(p), out = new Uint8Array(b.length); for(var i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; }
B.push = {
  isIOS: /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
  standalone: function(){ return navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches); },
  supported: function(){ return !!(sb && PUSH_URL && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window); },
  permission: function(){ return "Notification" in window ? Notification.permission : "unsupported"; },
  /* açık anahtar önceden alınır: izin penceresi dokunuşun hemen ardından açılmalı */
  prepare: function(){
    if(pushKey) return Promise.resolve(pushKey);
    return fetch(PUSH_URL).then(function(r){ return r.ok ? r.json() : Promise.reject(new Error("key")); }).then(function(j){ if(!j || !j.key) throw new Error("key"); pushKey = j.key; return pushKey; });
  },
  current: function(){ return navigator.serviceWorker.getRegistration().then(function(reg){ return reg ? reg.pushManager.getSubscription() : null; }); },
  enable: function(){
    var ask = Notification.requestPermission();
    return Promise.resolve(ask).then(function(p){
      if(p !== "granted"){ var e = new Error("izin"); e.code = p; throw e; }
      return Promise.all([navigator.serviceWorker.ready, B.push.prepare()]);
    }).then(function(x){
      var reg = x[0];
      return reg.pushManager.getSubscription().then(function(old){ return old || reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: fromB64u(x[1])}); });
    }).then(function(sub){
      var j = sub.toJSON();
      return sb.rpc("save_push_sub", {ep: sub.endpoint, key: j.keys.p256dh, sec: j.keys.auth}).then(function(r){ if(r.error) throw r.error; return true; });
    });
  },
  disable: function(){
    return B.push.current().then(function(sub){
      if(!sub) return;
      var ep = sub.endpoint;
      return sb.rpc("remove_push_sub", {ep: ep}).then(function(){ return sub.unsubscribe(); }, function(){ return sub.unsubscribe(); });
    });
  }
};

/* ---------- Ana ekran widget'ı (iPhone, Scriptable) ----------
   Kapak: yaklaşan gezinin çizimi (ya da kapak fotoğrafı) bu cihazda çizilir, widget deposuna konur; widget arka plan yapar.
   Kişiye özel okuma anahtarı oluşturulur; betik yalnız yaklaşan geziyi ve sıradaki ulaşımı okur. */
var LS_WTOK = "triplanner-widget-tok", LS_WCOV = "triplanner-widget-cover", COVER_V = 1;
function hex(buf){ return Array.prototype.map.call(new Uint8Array(buf), function(b){ return ("0" + b.toString(16)).slice(-2); }).join(""); }
function upcomingTrip(){
  var a = A(); if(!a) return null;
  var today = a.todayISO ? a.todayISO() : new Date().toISOString().slice(0, 10), best = null;
  (a.S.app.order || []).forEach(function(id){ var t = a.S.app.trips[id]; if(t && t.end >= today && (!best || t.start < best.start)) best = t; });
  return best;
}
function loadImg(src, cors){
  return new Promise(function(res, rej){ var im = new Image(); if(cors) im.crossOrigin = "anonymous"; im.onload = function(){ res(im); }; im.onerror = rej; im.src = src; });
}
/* iki boy: geniş (orta widget) ve kare (küçük ve büyük widget); yazı okunsun diye koyu geçiş */
function coverBlob(t, W, H, wide){
  var a = A(), photo = a.coverPhotoUrl ? a.coverPhotoUrl(t) : "";
  var svg = a.coverArtMarkup ? a.coverArtMarkup(t) : "";
  if(!photo && !svg) return Promise.reject(new Error("kapak"));
  svg = svg.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"');
  /* karede çizimin sağ tarafı (kule, dönme dolap, uçak) görünsün */
  if(!wide) svg = svg.replace('preserveAspectRatio="xMidYMid slice"', 'preserveAspectRatio="xMaxYMid slice"');
  var art = function(){ return loadImg("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg), false); };
  return (photo ? loadImg(photo, true).catch(art) : art()).then(function(im){
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var g = cv.getContext("2d"), iw = im.naturalWidth || W, ih = im.naturalHeight || H, s = Math.max(W / iw, H / ih);
    g.drawImage(im, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
    var l = wide ? g.createLinearGradient(0, 0, W, 0) : g.createLinearGradient(0, 0, 0, H);
    if(wide){ l.addColorStop(0, "rgba(8,12,36,.62)"); l.addColorStop(.55, "rgba(8,12,36,.22)"); l.addColorStop(1, "rgba(8,12,36,.05)"); }
    else { l.addColorStop(0, "rgba(8,12,36,.5)"); l.addColorStop(.45, "rgba(8,12,36,.12)"); l.addColorStop(1, "rgba(8,12,36,.6)"); }
    g.fillStyle = l; g.fillRect(0, 0, W, H);
    var b = g.createLinearGradient(0, H * .45, 0, H); b.addColorStop(0, "rgba(8,12,36,0)"); b.addColorStop(1, "rgba(8,12,36,.55)");
    g.fillStyle = b; g.fillRect(0, 0, W, H);
    return new Promise(function(res, rej){ cv.toBlob(function(x){ x ? res(x) : rej(new Error("kapak")); }, "image/jpeg", .86); });
  });
}
var covBusy = false;
function wcall(name){
  return sb.rpc(name).then(function(r){
    if(r.error){ var e = new Error(r.error.message || "hata"); e.missing = r.error.code === "PGRST202" || /could not find the function|does not exist/i.test(r.error.message || ""); throw e; }
    return r.data;
  });
}
B.widget = {
  available: function(){ return !!(sb && B.session); },
  info: function(){ return wcall("widget_token_info"); },
  savedToken: function(){ try{ return localStorage.getItem(LS_WTOK) || ""; }catch(e){ return ""; } },
  create: function(){ return wcall("widget_token_new").then(function(tok){ try{ localStorage.setItem(LS_WTOK, tok); localStorage.removeItem(LS_WCOV); }catch(e){} setTimeout(function(){ B.widget.syncCover(true); }, 300); return tok; }); },
  revoke: function(){ return wcall("widget_token_revoke").then(function(){ try{ localStorage.removeItem(LS_WTOK); localStorage.removeItem(LS_WCOV); }catch(e){} }); },
  /* iPhone uygulamasında widget kendiliğinden bağlanır: anahtar yoksa oluşturulur, ortak alana yazılır; kapak güncellenir, widget yenilenir */
  native: function(){
    if(!NATIVE || !sb || !B.session) return Promise.resolve(false);
    var tok = B.widget.savedToken();
    return (tok ? Promise.resolve(tok) : B.widget.create()).then(function(k){
      return nat("setWidget", {api: String(cfg.supabaseUrl || "").replace(/\/$/, ""), key: cfg.supabaseKey || "", token: k});
    }).then(function(){ return B.widget.syncCover(false); }).then(function(){ return nat("reloadWidget"); }).then(function(){ return true; }, function(){ return false; });
  },
  /* yaklaşan gezinin kapağı değiştiyse yeniden çizilip konur (bu cihazda widget kurulduysa) */
  syncCover: function(force){
    var tok = B.widget.savedToken(), t = upcomingTrip();
    if(!sb || !B.session || !tok || !t || covBusy) return Promise.resolve(false);
    var a = A(), sig = [COVER_V, tok.slice(0, 8), t.id, t.geo || "", t.color, t.cover || "", t.cover && a.coverPhotoUrl && a.coverPhotoUrl(t) ? 1 : 0].join("|");
    var last = ""; try{ last = localStorage.getItem(LS_WCOV) || ""; }catch(e){}
    if(!force && last === sig) return Promise.resolve(false);
    covBusy = true;
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(tok)).then(function(d){
      var dir = hex(d).slice(0, 32) + "/" + t.id, up = function(name, blob){
        return sb.storage.from("widget").upload(dir + "-" + name + ".jpg", blob, {upsert: true, contentType: "image/jpeg", cacheControl: "300"}).then(function(r){ if(r.error) throw r.error; });
      };
      return coverBlob(t, 1032, 484, true).then(function(m){ return up("m", m); })
        .then(function(){ return coverBlob(t, 600, 600, false); }).then(function(s){ return up("s", s); });
    }).then(function(){ try{ localStorage.setItem(LS_WCOV, sig); }catch(e){} covBusy = false; return true; }, function(){ covBusy = false; return false; });
  },
  /* betik şablonu sitenin kendisinden; adres, açık anahtar ve kişinin anahtarı yerleştirilir */
  script: function(tok){
    var app = new URL("./", location.href).href.split("#")[0];
    return fetch("widget-betik.js?v=" + Date.now(), {cache: "no-store"}).then(function(r){ return r.ok ? r.text() : Promise.reject(new Error("betik")); }).then(function(s){
      return s.replace("__URL__", String(cfg.supabaseUrl || "").replace(/\/$/, "")).replace("__KEY__", cfg.supabaseKey || "").replace("__TOKEN__", tok).replace("__APP__", app);
    });
  }
};

/* uygulamaya girince bir kez "Bildirimleri aç" penceresi (izin sorulmadıysa; "Şimdi değil" 7 gün susturur) */
var LS_PUSHASK = "triplanner-pushask";
B.maybeAskPush = function(){
  if(B.askedPush) return; B.askedPush = true;
  if(!B.push.supported() || B.push.permission() !== "default") return;
  var last = 0; try{ last = +(localStorage.getItem(LS_PUSHASK) || 0); }catch(e){}
  if(Date.now() - last < 7 * 864e5) return;
  B.push.prepare().catch(function(){});
  (function wait(n){
    var a = A(); if(!a) return;
    if(document.getElementById("tp-splash") || a.S.dialog || /^#(yeni-gezi)$/.test(location.hash)){ if(n < 60) setTimeout(function(){ wait(n + 1); }, 700); return; }
    a.S.dialog = {kind: "push-ask"}; a.render();
  })(0);
};
B.pushAskLater = function(){ try{ localStorage.setItem(LS_PUSHASK, String(Date.now())); }catch(e){} };

/* bildirime dokununca: #sohbet-<gezi> sohbeti açar */
function takeOpen(){
  var m = /^#sohbet-([A-Za-z0-9]{1,40})$/.exec(location.hash || ""); if(!m) return false;
  B.openChatFor = m[1];
  try{ history.replaceState(null, "", location.pathname + location.search + "#" + m[1] + "-tarihler"); }catch(e){}
  return true;
}
takeOpen();
function openChatTarget(){
  var id = B.openChatFor, a = A(); if(!id || !a || !a.S.app.trips[id]) return;
  B.openChatFor = null;
  setTimeout(function(){
    if(a.S.cur !== id){ try{ history.replaceState(null, "", a.href("tarihler", "", id)); }catch(e){} a.route(); }
    if(a.openChat) a.openChat();
  }, 0);
}
window.addEventListener("hashchange", function(){ if(takeOpen()){ var a = A(); if(a && a.route) a.route(); openChatTarget(); } });
if("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", function(e){
  var d = e.data; if(d && d.type === "open" && typeof d.hash === "string" && /^#[\w-]{1,80}$/.test(d.hash)) location.hash = d.hash;
});

function inviteUrl(tok){ return location.origin + location.pathname + "#davet-" + tok; }
function randomToken(){
  var abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", out = "", buf = new Uint8Array(24);
  (window.crypto || window.msCrypto).getRandomValues(buf);
  for(var i = 0; i < buf.length; i++) out += abc[buf[i] % abc.length];
  return out;
}
B.invite = {
  /* geçerli bir link varsa onu, yoksa yenisini verir (14 gün geçerli) */
  link: function(tripId){
    return sb.from("trip_invites").select("token").eq("trip_id", tripId).gt("expires_at", new Date().toISOString()).order("created_at", {ascending: false}).limit(1).then(function(r){
      if(r.error) throw r.error;
      if(r.data && r.data.length) return inviteUrl(r.data[0].token);
      var tok = randomToken();
      return sb.from("trip_invites").insert({token: tok, trip_id: tripId}).then(function(r2){ if(r2.error) throw r2.error; return inviteUrl(tok); });
    });
  },
  revoke: function(tripId){ return sb.from("trip_invites").delete().eq("trip_id", tripId).then(function(r){ if(r.error) throw r.error; }); }
};

/* Gezi ayarlarında ve Kişiler penceresinde paylaşım */
B.Members = function(p){
  var t = T(), id = p.tripId;
  var list = React.useState(null), email = React.useState(""), err = React.useState(""), busy = React.useState(false);
  var url = React.useState(""), lerr = React.useState(""), mail = React.useState(false);
  var owner = B.ownerOf(id), mine = B.isOwner(id), onServer = !!owner;
  var app = A(), trip = app && app.S.app.trips[id], name = trip ? trip.name : "Gezi";
  function flash(x){ var a = A(); if(a && a.flash) a.flash(x); }
  function load(){
    sb.from("trip_members").select("email").eq("trip_id", id).order("added_at").then(function(r){ if(!r.error) list[1](r.data.map(function(x){ return x.email; })); });
  }
  function prep(){
    lerr[1]("");
    B.invite.link(id).then(function(u){ url[1](u); }, function(e){
      lerr[1](e && (e.code === "42P01" || /trip_invites/.test(e.message || "")) ? "Davet linki için Supabase'de invite.sql bir kez çalıştırılmalı." : "Link hazırlanamadı. Bağlantını kontrol et.");
    });
  }
  React.useEffect(function(){ if(sb && onServer){ load(); if(mine) prep(); } }, [id, onServer, mine]);
  /* paylaş menüsü dokunuşun içinde açılmalı (iPhone); link bu yüzden önceden hazırlanır */
  function msg(){ return "“" + name + "” gezisine katıl! Linke dokun, Google hesabınla giriş yap; gezi açılır."; }
  function copy(){
    var s = msg() + " " + url[0];
    function ok(){ flash("Davet linki kopyalandı."); }
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(ok, fallback); else fallback();
    function fallback(){ var ta = document.createElement("textarea"); ta.value = s; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-9999px"; document.body.appendChild(ta); ta.select(); try{ document.execCommand("copy"); ok(); }catch(e){} document.body.removeChild(ta); }
  }
  function share(){
    if(!url[0]) return;
    if(navigator.share) navigator.share({title: "Triplanner daveti", text: msg(), url: url[0]}).catch(function(){});
    else copy();
  }
  function renew(){
    url[1]("");
    B.invite.revoke(id).then(function(){ prep(); flash("Yeni link hazır. Eski link artık çalışmaz."); }, function(){ prep(); });
  }
  function add(e){
    e.preventDefault(); e.stopPropagation();
    var v = email[0].trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){ err[1]("Geçerli bir e-posta yaz."); return; }
    if(v === myEmail()){ err[1]("Bu senin adresin."); return; }
    busy[1](true); err[1]("");
    sb.from("trip_members").insert({trip_id: id, email: v}).then(function(r){
      busy[1](false);
      if(r.error){ err[1](r.error.code === "23505" ? "Bu kişi zaten ekli." : "Eklenemedi. Bağlantını kontrol et."); return; }
      email[1](""); load();
    });
  }
  function remove(v){ sb.from("trip_members").delete().eq("trip_id", id).eq("email", v).then(function(r){ if(!r.error) load(); }); }
  var people = list[0] || [];
  function row(key, label, tag, onRemove){
    return h("li", {key: key, className: "tpb-members__row"},
      h(t.Icon, {name: "user", size: 18}), h("span", {className: "body-sm app-ellipsis", style: {flex: 1, minWidth: 0}}, label),
      tag ? h("span", {className: "label app-muted"}, tag) : null,
      onRemove ? h(t.IconButton, {icon: "close", label: label + " geziden çıkarılsın", size: "sm", onClick: onRemove}) : null);
  }
  return h("div", {className: "app-zone tpb-members"},
    p.bare ? null : h("h3", {className: "label app-muted", style: {margin: 0}}, "Kişiler"),
    !onServer ? h("p", {className: "body-sm app-muted", style: {margin: 0}}, "Gezi kaydedilince buradan kişi ekleyebilirsin.")
    : !mine ? h("p", {className: "body-sm", style: {margin: 0}}, "Bu geziyi " + (owner.email || "başka biri") + " seninle paylaştı. Planları ve harcamaları birlikte düzenliyorsunuz.") : null,
    onServer && mine ? h("div", {className: "tpb-invite"},
      h(t.Button, {variant: "primary", icon: "share", full: true, onClick: share, disabled: !url[0]}, url[0] ? "Davet linkini gönder" : (lerr[0] ? "Davet linki yok" : "Link hazırlanıyor…")),
      lerr[0] ? h("p", {className: "body-sm tp-field__error", role: "alert", style: {margin: 0}}, lerr[0])
        : h("p", {className: "body-sm app-muted", style: {margin: 0}}, "WhatsApp ya da mesajla gönder. Linke dokunan, Google ile girince geziye katılır. Link 14 gün geçerli."),
      url[0] ? h("div", {className: "tpb-invite__acts"},
        h(t.Button, {variant: "ghost", size: "sm", icon: "copy", onClick: copy}, "Linki kopyala"),
        h(t.Button, {variant: "ghost", size: "sm", icon: "refresh", onClick: renew}, "Linki yenile")) : null) : null,
    onServer ? h("ul", {className: "tpb-members__list", "aria-label": "Gezidekiler"},
      row("owner", mine ? "Sen" : (owner.email || "Sahibi"), "Sahibi", null),
      people.map(function(v){ return row(v, v === myEmail() ? "Sen (" + v + ")" : v, null, mine ? function(){ remove(v); } : null); })) : null,
    onServer && mine ? (mail[0] ? h("div", {className: "tpb-members__add", onKeyDown: function(e){ if(e.key === "Enter"){ add(e); } }},
        h("div", {style: {flex: 1, minWidth: 0}}, h((window.TPA && TPA.Field) || t.TextField, {label: "E-posta", value: email[0], placeholder: "arkadas@gmail.com", inputMode: "email", autoFocus: true, onChange: function(v){ email[1](v); err[1](""); }, error: err[0] || undefined})),
        h(t.Button, {variant: "secondary", icon: "plus", onClick: add, disabled: busy[0]}, "Ekle"))
      : h(t.Button, {variant: "ghost", size: "sm", icon: "plus", onClick: function(){ mail[1](true); }}, "E-postayla ekle")) : null);
};
})();

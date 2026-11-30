/* Pencereler: plan, ulaşım (4 adım), madde, önemli bilgiler, gezi. */
(function(){
"use strict";
var A = window.TPA, D = A.D, T = A.T, h = A.h, F = A.F, S = A.S;
/* close: kaydettikten sonra doğrudan kapatır. ask: kullanıcı kapatmak isteyince; formda değişiklik varsa önce sorar. */
function close(){ S.dirty = false; S.askClose = false; S.dialog = null; A.render(); }
function ask(){ if(S.dirty){ S.askClose = true; A.render(); } else close(); }
function keep(){ S.askClose = false; A.render(); }
A.closeDialog = close; A.askCloseDialog = ask;
/* pencerenin içindeki Escape'i pencerenin kendisi karşılar; bu yalnızca odak dışarıdayken */
document.addEventListener("keydown", function(e){
  if(e.key !== "Escape" || !S.dialog) return;
  if(e.target && e.target.closest && e.target.closest(".tp-scrim,.tp-sheetwrap")) return;
  if(S.askClose) keep(); else ask();
});

function useForm(init){
  var st = React.useState(init);
  return [st[0], function(k, v){ A.markDirty(); st[1](function(o){ var n = Object.assign({}, o); if(typeof k === "object") Object.assign(n, k); else n[k] = v; return n; }); }];
}
function fixLink(s){ s = (s || "").trim(); if(!s) return ""; return D.safeLink(/^https?:/i.test(s) ? s : "https://" + s); }
/* Form pencereleri: telefonda alttan açılan pencere, masaüstünde ortada */
function Modal(p){ return A.isPhone ? h(T.Sheet, Object.assign({placement: "bottom", direction: "none"}, p, {width: undefined})) : h(T.Dialog, p); }
/* Pencere düğmeleri: telefonda altta sabit, yan yana ve tam genişlikte (ulaşım penceresiyle aynı); Vazgeç çerçeveli.
   Sil gibi ek düğmeler sabit alanın üstünde kendi satırında. */
function Foot(p){
  if(!A.isPhone) return h("div", {className: "app-dialogfoot app-stickyfoot"}, p.left || h("span"), h("div", {className: "app-row"}, p.children));
  var btns = React.Children.toArray(p.children).filter(Boolean).map(function(el){ return el.props && el.props.variant === "ghost" ? React.cloneElement(el, {variant: "outline"}) : el; });
  return h(F, null, p.left ? h("div", {className: "app-row app-foot__left"}, p.left) : null,
    h("div", {className: "app-stickyfoot app-foot--phone"}, btns));
}

/* ---------- Plan ---------- */
function PlanDialog(p){
  var t = A.trip(), it = p.id ? t.items[p.id] : null, where = it ? A.whereIs(t, p.id) : (p.newIn || A.view().day);
  var f = useForm(it ? {time: it.time, title: it.title, note: it.note, cat: it.cat, link: it.link, where: where, critical: it.critical}
    : {time: "", title: "", note: "", cat: "gezi", link: "", where: where, critical: false});
  var err = React.useState(""), del = React.useState(false);
  var v = f[0], set = f[1];
  function save(e){
    e.preventDefault();
    if(!v.title.trim()){ err[1]("Yerin ya da etkinliğin adını yaz."); return; }
    var x = it || {id: D.uid("i")};
    x.time = D.str(v.time.trim(), 40); x.title = D.str(v.title.trim(), 160); x.note = D.str(v.note, 800); x.cat = v.cat; x.link = fixLink(v.link); x.critical = !!v.critical;
    if(!it){ t.items[x.id] = x; A.moveItem(t, x.id, v.where, A.dayById(t, v.where) ? "time" : 0); A.stamp(x);
      if(A.dayById(t, v.where)) A.log(t, "plan", x.id, "“" + x.title + "” planını ekledi, " + A.dayLabel(t, v.where));
      else A.log(t, "idea", x.id, "“" + x.title + "” önerisini kenar listesine ekledi"); }
    else if(v.where !== where) A.moveItem(t, x.id, v.where, A.dayById(t, v.where) ? "time" : 0);
    A.commit(); close();
    A.flash(it ? "Plan güncellendi." : "“" + x.title + "” eklendi.");
  }
  function remove(){
    var snap = A.snapshot(), arr = A.listOf(t, where); arr.splice(arr.indexOf(p.id), 1); delete t.items[p.id];
    t.expenses.forEach(function(e){ if(e.ref === p.id && e.source === "plan"){ e.ref = ""; e.source = "manual"; } });
    A.commit(); close(); A.flash("Plan silindi.", function(){ A.restore(snap); });
  }
  var whereOpts = t.days.map(function(d){ return {label: A.dayLabel(t, d.id, true) + ", " + A.dayTitle(t, d), value: d.id}; }).concat([{label: "Kenar listesi, çıkardıkların", value: "removed"}, {label: "Kenar listesi, öneriler", value: "ideas"}]);
  var linked = it ? t.expenses.filter(function(e){ return e.ref === it.id; }) : [];
  var crit = h(T.Checkbox, {label: "1 saat önce hatırlat", description: "Kaçırılmaması gereken saat: kartta öne çıkar, bildirimin açıksa 1 saat önce haber verilir.", checked: v.critical, onChange: function(x){ set("critical", x); }});
  /* telefonda saat tekerlekle, ülke saati düğmeyle seçilir */
  /* deneme: bu formda kayan başlıklı alanlar */
  var timeField = h(F, null, h(A.TimeInput, {label: "Saat", value: v.time, zones: A.tripZones(t), onChange: function(x){ set("time", x); }}), crit);
  var titleField = h(A.FloatField, {label: "Yer / etkinlik", required: true, value: v.title, onChange: function(x){ set("title", x); err[1](""); }, error: err[0] || undefined, autoFocus: !it && !A.isPhone});
  return h(Modal, {title: it ? "Planı düzenle" : "Yeni plan", width: "560px", onClose: ask},
    h("form", {className: "app-stack app-ffform", onSubmit: save},
      titleField,
      timeField,
      h(A.Select, {label: "Tür", float: true, value: v.cat, options: Object.keys(D.CATS).map(function(c){ return {label: D.CATS[c], value: c}; }), onChange: function(x){ set("cat", x); }}),
      h(A.Select, {label: "Nerede", float: true, value: v.where, options: whereOpts, onChange: function(x){ set("where", x); }}),
      h(A.FloatField, {label: "Bağlantı", value: v.link, inputMode: "url", onChange: function(x){ set("link", x); }}),
      h(A.FloatField, {label: "Not", multiline: true, rows: 3, value: v.note, onChange: function(x){ set("note", x); }}),
      it ? h("div", {className: "app-row app-row--wrap"},
        linked.length ? h(T.Chip, {icon: "wallet"}, linked.length + " harcama bağlı") : null,
        it.cat !== "ulasim" ? h(T.Button, {size: "sm", variant: "ghost", icon: "wallet", onClick: function(){
          var preset = {ref: it.id, title: it.title, cat: D.CAT_TO_EXP[it.cat] || "sights", day: A.dayById(t, where) ? where : (A.todayDayId(t) || "pre")};
          S.dialog = A.isPhone ? {kind: "expense", preset: preset} : null; if(!A.isPhone){ S.expOpen = true; S.expPreset = preset; A.go("harcamalar"); } else A.render(); }}, "Harcama ekle")
          : h(T.Button, {size: "sm", variant: "ghost", icon: "route", onClick: function(){ S.dialog = {kind: "transit", id: it.id}; A.render(); }}, "Ulaşım ayrıntıları")) : null,
      h(Foot, {left: it ? h(F, null, del[0] ? h(A.Confirm, {text: "Kalıcı olarak silinsin mi?", onYes: remove, onNo: function(){ del[1](false); }}) : null, h("div", {className: "app-row"}, h(T.Button, {variant: "ghost", icon: "trash", onClick: function(){ del[1](true); }}, "Sil"),
        A.chatApi && A.chatApi() ? h(T.Button, {variant: "ghost", icon: "share", onClick: function(){ close(); A.openChat({k: it.cat === "ulasim" ? "transit" : "plan", id: it.id, l: D.str(it.title || "Plan", 80)}); }}, "Sohbette bahset") : null)) : null},
        h(T.Button, {variant: "ghost", onClick: ask}, "Vazgeç"), h(T.Button, {variant: "primary", type: "submit"}, it ? "Kaydet" : "Ekle"))));
}

/* ---------- Ulaşım: 4 adım ---------- */
var MODE_ITEMS = [["plane","Uçak","plane"],["bus","Otobüs","bus"],["train","Tren","train"],["car","Araç / transfer","car"],["taxi","Taksi / Bolt","car"],["walk","Yürüyüş","walk"],["border","Sınır geçişi","id"]];
function TicketFile(p){
  var ref = React.useRef(null), busy = React.useState(false), err = React.useState("");
  function pick(e){
    var f = e.target.files && e.target.files[0]; e.target.value = ""; if(!f) return;
    busy[1](true); err[1]("");
    A.uploadTicket(f).then(function(r){ busy[1](false); p.onChange(r); }, function(x){ busy[1](false); err[1](x && x.message ? x.message : "Dosya yüklenemedi."); });
  }
  var v = p.value;
  return h("div", {className: "app-stack", style: {gap: "var(--space-2)"}},
    h("span", {className: "body-sm-strong"}, "Bilet dosyası"),
    v ? h("div", {className: "app-tile app-ticketfile"}, h("span", {className: "app-icontile"}, h(T.Icon, {name: v.type === "pdf" ? "paperclip" : "image-add", size: 18})),
        h("span", {className: "body-sm app-ellipsis", style: {flex: 1, minWidth: 0}}, v.name),
        h(T.IconButton, {icon: "close", label: "Dosyayı kaldır", size: "sm", onClick: function(){ p.onChange(null); }}))
      : h(T.Button, {icon: busy[0] ? "refresh" : "paperclip", onClick: function(){ if(!busy[0] && ref.current) ref.current.click(); }}, busy[0] ? "Yükleniyor…" : "Fotoğraf ya da PDF ekle"),
    h("input", {ref: ref, type: "file", accept: "image/*,application/pdf,.pdf", className: "tp-sr", "aria-label": "Bilet dosyası", onChange: pick}),
    err[0] ? h("p", {className: "body-sm tp-field__error", role: "alert", style: {margin: 0}}, err[0]) : h("p", {className: "body-sm app-muted", style: {margin: 0}}, "Biniş kartı ya da e-bilet; kapıda göstermek için tam ekran açılır."));
}
function TransitSheet(p){
  var t = A.trip(), it = p.id ? t.items[p.id] : null, where = it ? A.whereIs(t, p.id) : (p.day || A.view().day);
  var parts = it && !it.origin && /→/.test(it.title || "") ? it.title.split("→").map(function(s){ return s.trim(); }) : null;
  var f = useForm(it ? {mode: A.modeOf(it), origin: it.origin || (parts ? parts[0] : ""), dest: it.dest || (parts ? parts.slice(1).join(" → ") : ""), title: it.title, day: A.dayById(t, where) ? where : A.view().day,
      time: it.time, end: it.end || "", duration: it.duration || "", amount: it.priceAmount ? D.fmtNum(it.priceAmount, it.priceAmount % 1 !== 0) : "", currency: it.priceCur || (t.currency || "TL"),
      addExp: !it.noExpense, note: it.note, link: it.link, critical: it.critical,
      carrier: it.carrier || "", code: it.code || "", seat: it.seat || "", fromCode: it.fromCode || "", toCode: it.toCode || "", flex: A.isFlexTransit(it), flexTouched: typeof it.flex === "boolean", ticket: it.ticket || null}
    : {mode: "bus", origin: "", dest: "", title: "", day: where, time: "", end: "", duration: "", amount: "", currency: t.currency || "TL", addExp: true, note: "", link: "", critical: false,
      carrier: "", code: "", seat: "", fromCode: "", toCode: "", flex: false, flexTouched: false, ticket: null});
  var v = f[0], set = f[1];
  var step = React.useState(p.step || 0), err = React.useState(""), dir = React.useState("forward");
  /* "Harcamalara ekle" işaretliyse bilet fiyatı zorunlu */
  var amtErr = React.useState(""), amtRef = React.useRef(null);
  function priceMissing(){ return v.addExp && !(D.parseAmount(v.amount) > 0); }
  function askPrice(){
    amtErr[1]("Bilet fiyatını yaz ya da “Harcamalara ekle” işaretini kaldır.");
    setTimeout(function(){ var el = amtRef.current && amtRef.current.querySelector("input"); if(el){ el.focus(); el.scrollIntoView({block: "nearest", behavior: "smooth"}); } }, 80);
    if(A.haptic) A.haptic();
  }
  var flexOk = A.canFlex(v.mode), flex = flexOk && v.flex;
  /* bilet bilgileri katlanır: doluysa açık başlar */
  var tkOpen = React.useState(true), moreOpen = React.useState(!!(it && (it.note || it.link)));
  var title = v.title && it && v.title !== (v.origin + " → " + v.dest) ? v.title : ((v.origin || "?") + " → " + (v.dest || "?"));
  if(v.mode === "border" && !v.dest) title = v.origin ? v.origin + " sınırı" : "Sınır geçişi";
  function next(){
    if(step[0] === 1 && (!v.origin.trim() || (v.mode !== "border" && !v.dest.trim()))){ err[1](v.mode === "border" ? "Sınır kapısının adını yaz." : "Nereden ve nereye yaz."); return; }
    if(step[0] === 2 && priceMissing()){ askPrice(); return; }
    err[1](""); dir[1]("forward"); if(step[0] < 3) step[1](step[0] + 1); else save();
  }
  function back(){ dir[1]("back"); if(step[0] > 0) step[1](step[0] - 1); else ask(); }
  function save(){
    if(priceMissing()){ dir[1]("back"); step[1](2); askPrice(); return; }
    var x = it || {id: D.uid("u"), cat: "ulasim"};
    x.cat = "ulasim"; x.mode = v.mode; x.origin = D.str(v.origin.trim(), 80); x.dest = D.str(v.dest.trim(), 80);
    x.title = D.str(it && v.title && v.title !== (parts ? parts.join(" → ") : "") && v.title !== title && !/→/.test(v.title) ? v.title : title, 160);
    ["carrier", "code", "seat"].forEach(function(k){ var val = D.str(String(v[k] || "").trim(), k === "carrier" ? 60 : (k === "code" ? 24 : 40)); if(val) x[k] = val; else delete x[k]; });
    /* havalimanı kodu şehirden kendiliğinden bulunur */
    var codes = {fromCode: v.mode === "plane" ? D.airportOf(v.origin) : "", toCode: v.mode === "plane" ? D.airportOf(v.dest) : ""};
    ["fromCode", "toCode"].forEach(function(k){ if(codes[k]) x[k] = codes[k]; else delete x[k]; });
    /* esnek saat yalnız açıkça işaretlenirse; işaretliyse hatırlatma gitmez */
    if(!flexOk) delete x.flex; else x.flex = !!v.flex;
    if(v.ticket) x.ticket = v.ticket; else delete x.ticket;
    x.time = D.str(v.time.trim(), 40); x.end = D.str(v.end.trim(), 20); x.duration = D.str(v.duration.trim(), 40); x.note = D.str(v.note, 800); x.link = fixLink(v.link); x.critical = !!v.critical;
    /* fiyat yalnız "Harcamalara ekle" işaretliyken girilir */
    var amount = v.addExp ? D.parseAmount(v.amount) : 0;
    if(amount){ x.priceAmount = amount; x.priceCur = v.currency; } else { delete x.priceAmount; delete x.priceCur; }
    if(v.addExp) delete x.noExpense; else x.noExpense = true;
    if(!it){ t.items[x.id] = x; A.moveItem(t, x.id, v.day, "time"); A.stamp(x);
      A.log(t, "transit", x.id, "“" + x.title + "” yolculuğunu ekledi, " + A.dayLabel(t, v.day) + (x.time ? " " + x.time : "")); }
    else if(v.day !== where) A.moveItem(t, x.id, v.day, "time");
    var v2 = A.view(); v2.transit = x.id; v2.day = v.day; A.saveViews();
    A.commit(); close();
    A.flash(it ? "Yolculuk güncellendi." : "“" + x.title + "” eklendi" + (amount && v.addExp ? "; Harcamalar'a da düştü." : "."));
  }
  var dayOpts = t.days.map(function(d){ return {label: A.dayLabel(t, d.id, true) + ", " + A.dayTitle(t, d), value: d.id}; });
  var body;
  /* kare kartlar, üçlü sıra; sınır geçişi ayrı seçenek değil (yürüyerek ya da araçla seçilir), eski kayıtlarda görünür */
  if(step[0] === 0) body = h("div", {className: "app-modetiles"}, h(T.RadioGroup, {label: "Nasıl gidiyorsun?", variant: "tiles", columns: 3, value: v.mode, onChange: function(x){ set({mode: x}); },
    items: MODE_ITEMS.filter(function(m){ return m[0] !== "border" || (it && A.modeOf(it) === "border"); }).map(function(m){ return {label: m[1], value: m[0], icon: m[2]}; })}));
  else if(step[0] === 1) body = h("div", {className: "app-stack"},
    v.mode === "border" ? h(T.TextField, {label: A.req("Sınır kapısı"), value: v.origin, placeholder: "Sarp", onChange: function(x){ set("origin", x); err[1](""); }, autoFocus: !A.isPhone})
      : h(A.CityInput, {label: A.req("Nereden"), value: v.origin, placeholder: v.mode === "plane" ? "İstanbul" : "Batum", mode: v.mode, trip: t, autoFocus: !A.isPhone, onChange: function(x){ set("origin", x); err[1](""); }}),
    v.mode === "border" ? null : h(A.CityInput, {label: A.req("Nereye"), value: v.dest, placeholder: v.mode === "plane" ? "Kayseri" : "Kutaisi", mode: v.mode, trip: t, onChange: function(x){ set("dest", x); err[1](""); }}),
    err[0] ? h("p", {className: "body-sm tp-field__error", role: "alert", style:{margin:0}}, err[0]) : null,
    A.isPhone ? h("div", {className: "tp-field"}, h("span", {className: "label tp-field__label"}, "Gün"), h(A.DayWheel, {t: t, id: "trdw", noPre: true, label: "Gün", value: v.day, onChange: function(x){ set("day", x); }}))
      : h(T.Select, {label: "Gün", value: v.day, options: dayOpts, onChange: function(x){ set("day", x); }}),
    A.isPhone ? h("div", {className: "tp-field"}, h("span", {className: "label tp-field__label"}, "Saatler"),
        h(A.ClockRows, {zones: A.tripZones(t), rows: [
          {id: "trk", label: v.mode === "plane" ? "Biniş" : "Kalkış", value: v.time, onChange: function(x){ set("time", x); }},
          {id: "trv", label: v.mode === "plane" ? "İniş" : "Varış", optional: true, value: v.end, onChange: function(x){ set("end", x); }}]}))
      : h("div", {className: "app-two"},
      h(T.TextField, {label: v.mode === "plane" ? "Biniş saati" : "Kalkış saati", value: v.time, placeholder: "08:40", onChange: function(x){ set("time", x); }, hint: "Ülke saati farklıysa sonuna TR ya da GE yaz."}),
      h(T.TextField, {label: v.mode === "plane" ? "İniş saati" : "Varış saati", optional: true, value: v.end, placeholder: "11:00", onChange: function(x){ set("end", x); }})),
    /* saatle ilgili seçenekler saatlerin hemen altında (planlardaki gibi) */
    /* yolculuklar kendiliğinden hatırlatılır: uçuş 3 saat, diğerleri 1 saat önce */
    v.time && !flex ? h("p", {className: "app-hint"}, h(T.Icon, {name: "bell", size: 14}), v.mode === "plane" ? "Uçuştan 3 saat önce hatırlatılır." : "Yola çıkmadan 1 saat önce hatırlatılır.") : null,
    flexOk ? h(T.Checkbox, {label: "Saati esnek", description: "Saati belli değilse işaretle: hatırlatma gönderilmez, Ulaşım'da sade bir satır olarak durur.", checked: v.flex, onChange: function(x){ set({flex: x, flexTouched: true}); }}) : null);
  else if(step[0] === 2){
    var tkSum = [v.carrier, v.code, v.seat].map(function(x){ return String(x || "").trim(); }).filter(Boolean).concat(v.ticket ? ["dosya ekli"] : []).join(", ");
    body = h("div", {className: "app-tsteps"},
      /* 1) bilet: renkli, katlanır kart */
      flex ? null : h("div", {className: "app-tkfold" + (tkOpen[0] ? " is-open" : "")},
        h("button", {type: "button", className: "app-tkfold__head", "aria-expanded": tkOpen[0] ? "true" : "false", "aria-controls": "tk-fields", onClick: function(){ tkOpen[1](!tkOpen[0]); }},
          h("span", {className: "app-tkfold__ic", "aria-hidden": "true"}, h(T.Icon, {name: "ticket", size: 20})),
          h("span", {className: "app-tkfold__title"}, h("span", {className: "app-tkfold__name"}, "Bilet bilgileri"),
            h("span", {className: "body-sm app-ellipsis app-tkfold__sum"}, tkSum || "Firma, " + (v.mode === "plane" ? "uçuş" : "sefer") + " no, koltuk, dosya")),
          h(T.Icon, {name: "chevron-down", size: 20, className: "app-tkfold__chev"})),
        h(A.Expand, {open: tkOpen[0]}, h("div", {id: "tk-fields", className: "app-stack app-tkfold__body"},
          h("div", {className: "app-two"},
            h(T.TextField, {label: "Firma", value: v.carrier, placeholder: v.mode === "plane" ? "Pegasus" : (v.mode === "train" ? "GR" : "Metro"), onChange: function(x){ set("carrier", x); }}),
            h(T.TextField, {label: v.mode === "plane" ? "Uçuş no" : "Sefer no", value: v.code, placeholder: v.mode === "plane" ? "PC 2846" : "1234", onChange: function(x){ set("code", x); }})),
          h(T.TextField, {label: v.mode === "plane" ? "Koltuk ya da kapı" : "Koltuk ya da peron", value: v.seat, placeholder: v.mode === "plane" ? "14C" : "Peron 7", onChange: function(x){ set("seat", x); }}),
          h(TicketFile, {value: v.ticket, onChange: function(x){ set("ticket", x); }})))),
      /* 2) harcama: başlıksız, bilet kartının hemen altında; fiyat işaretin altında */
      h("div", {className: "app-tgroup app-tgroup--tight"},
        h(T.Checkbox, {label: "Harcamalara ekle", checked: v.addExp, strong: true, onChange: function(x){ set("addExp", x); if(!x) amtErr[1](""); }}),
        h(A.Expand, {open: v.addExp}, h("div", {ref: amtRef, className: "app-expwith__field app-nolabel" + (amtErr[0] ? " is-invalid" : "")},
          h(T.MoneyField, {label: "Bilet fiyatı", placeholder: "Bilet fiyatı", value: v.amount, currency: v.currency, currencies: D.curList(t), autoFocus: p.step === 2 && !A.isPhone,
            onChange: function(o){ set({amount: o.value, currency: o.currency}); if(amtErr[0] && D.parseAmount(o.value) > 0) amtErr[1](""); }}),
          amtErr[0] ? h("p", {className: "body-sm tp-field__error app-hint", role: "alert"}, h(T.Icon, {name: "warning", size: 14}), amtErr[0])
            : h("p", {className: "app-hint"}, h(T.Icon, {name: "info", size: 14}), "Gidiş-dönüş tek biletse toplamı yaz.")))),
      /* 3) ek bilgiler: katlanır */
      h("div", {className: "app-tkfold app-tkfold--plain" + (moreOpen[0] ? " is-open" : "")},
        h("button", {type: "button", className: "app-tkfold__head", "aria-expanded": moreOpen[0] ? "true" : "false", "aria-controls": "tk-more", onClick: function(){ moreOpen[1](!moreOpen[0]); }},
          h("span", {className: "app-tkfold__ic", "aria-hidden": "true"}, h(T.Icon, {name: "edit", size: 18})),
          h("span", {className: "app-tkfold__title"}, h("span", {className: "app-tkfold__name"}, "Ek bilgiler"),
            h("span", {className: "body-sm app-ellipsis app-tkfold__sum"}, [v.note && "not", v.link && "bağlantı"].filter(Boolean).join(" ve ").replace(/^./, function(x){ return x.toLocaleUpperCase("tr"); }) + ((v.note || v.link) ? " eklendi" : "Not ve bağlantı"))),
          h(T.Icon, {name: "chevron-down", size: 20, className: "app-tkfold__chev"})),
        h(A.Expand, {open: moreOpen[0]}, h("div", {id: "tk-more", className: "app-stack app-tkfold__body"},
          h(T.TextField, {label: "Not", optional: true, multiline: true, rows: 2, value: v.note, placeholder: "Rezervasyon kodu, şoför numarası…", onChange: function(x){ set("note", x); }}),
          h(T.TextField, {label: "Bağlantı", optional: true, value: v.link, placeholder: "https://", onChange: function(x){ set("link", x); }})))));
  }
  else {
    var amount = v.addExp ? D.parseAmount(v.amount) : 0;
    var rows = [["route", D.MODES[v.mode], title], ["calendar", "Gün ve saat", A.dayLabel(t, v.day, true) + (v.time ? ", " + v.time : "") + (v.end ? " → " + v.end : "")],
      ["cash", "Bilet fiyatı", amount ? D.fmtMoney(amount, v.currency) + ", Harcamalar'a eklenecek" : "Harcamalara eklenmeyecek"], ["calendar", "Plan", "Günün planında saatine göre yerine oturur"]];
    if(v.duration) rows.splice(2, 0, ["clock", "Süre", v.duration]);
    var tk = [v.carrier, v.code, v.seat].map(function(x){ return String(x || "").trim(); }).filter(Boolean).join(", ");
    if(flex) rows.splice(1, 0, ["car", "Saati esnek", "Ulaşım'da sade satır olarak görünür"]);
    else if(tk || v.ticket) rows.splice(1, 0, ["ticket", "Bilet", (tk || "") + (v.ticket ? (tk ? ", " : "") + "dosya ekli" : "")]);
    body = h("div", {className: "app-stack"}, rows.map(function(r, i){
      return h("div", {key: i, className: "app-tile"}, h("span", {className: "app-icontile"}, h(T.Icon, {name: r[0], size: 18})),
        h("div", {style:{minWidth:0}}, h("div", {className: "body-sm-strong"}, r[1]), h("div", {className: "body-sm app-muted"}, r[2])));
    }));
  }
  /* pencere adımlar arasında yerinde kalır; yalnız içerik kayarak değişir, yükseklik yumuşakça uyar */
  body = h(A.SmoothHeight, null, h("div", {key: step[0], className: dir[0] === "back" ? "tp-enter-back" : "tp-enter-forward"}, body));
  return h(T.Sheet, {title: it ? "Yolculuğu düzenle" : "Ulaşım ekle", eyebrow: (step[0] + 1) + "/4", steps: ["Tür", "Güzergah", "Ayrıntı", "Kontrol"], current: step[0],
    placement: A.isPhone ? "bottom" : "right", direction: "none",
    primaryLabel: step[0] === 3 ? (it ? "Kaydet" : "Ekle") : "Devam", primaryIconEnd: step[0] === 3 ? undefined : "arrow-right", primaryIcon: step[0] === 3 ? "check" : undefined,
    secondaryLabel: step[0] === 0 ? "Vazgeç" : "Geri", onPrimary: next, onSecondary: back, onClose: ask}, body,
    it && step[0] === 0 ? h("div", {style:{marginTop: "var(--space-4)"}}, h(T.Button, {variant: "ghost", icon: "trash", onClick: function(){
      var snap = A.snapshot(), arr = A.listOf(t, where); if(arr) arr.splice(arr.indexOf(it.id), 1); delete t.items[it.id]; A.commit(); close(); A.flash("Yolculuk silindi.", function(){ A.restore(snap); }); }}, "Yolculuğu sil")) : null);
}

/* ---------- Madde ---------- */
function CheckDialog(p){
  var t = A.trip(), c = p.id ? t.checklist.find(function(x){ return x.id === p.id; }) : null;
  return h(Modal, {title: c ? "Maddeyi düzenle" : "Madde ekle", width: "520px", onClose: ask}, h(A.CheckForm, {t: t, item: c, group: p.group, onDone: close}));
}

/* ---------- Önemli bilgiler ---------- */
function KeyInfoDialog(){
  var t = A.trip();
  var st = React.useState(t.keyinfo.map(function(k){ return Object.assign({}, k); }));
  var rows = st[0];
  function upd(i, k, val){ var n = rows.slice(); n[i] = Object.assign({}, n[i]); n[i][k] = val; st[1](n); }
  return h(Modal, {title: "Önemli bilgiler", description: "Ulaşım'da en üstte durur. Uyarılı olanlar gezi günlerinde öne çıkar.", width: "620px", onClose: ask},
    h("form", {className: "app-stack", onSubmit: function(e){ e.preventDefault(); t.keyinfo = rows.filter(function(r){ return r.label.trim() || r.value.trim(); }).slice(0, 12).map(function(r){ return {id: r.id, label: D.str(r.label, 40), value: D.str(r.value, 80), sub: D.str(r.sub, 120), warn: !!r.warn}; }); A.commit(); close(); }},
      rows.map(function(r, i){
        return h("div", {key: r.id, className: "app-card app-stack"},
          h("div", {className: "app-two"}, h(T.TextField, {label: "Başlık", value: r.label, placeholder: "Gidiş", onChange: function(x){ upd(i, "label", x); }}), h(T.TextField, {label: "Bilgi", value: r.value, placeholder: "30 Ara 19:35 İstanbul", onChange: function(x){ upd(i, "value", x); }})),
          h(T.TextField, {label: "Alt satır", optional: true, value: r.sub, onChange: function(x){ upd(i, "sub", x); }}),
          h("div", {className: "app-row"}, h(T.Checkbox, {label: "Uyarı", checked: r.warn, onChange: function(x){ upd(i, "warn", x); }}), h("span", {style:{flex:1}}),
            h(T.Button, {size: "sm", variant: "ghost", icon: "trash", onClick: function(){ st[1](rows.filter(function(_, j){ return j !== i; })); }}, "Kaldır")));
      }),
      rows.length < 12 ? h(T.Button, {variant: "outline", icon: "plus", onClick: function(){ st[1](rows.concat([{id: D.uid("ki"), label: "", value: "", sub: "", warn: false}])); }}, "Bilgi ekle") : null,
      h(Foot, null, h(T.Button, {variant: "ghost", onClick: ask}, "Vazgeç"), h(T.Button, {variant: "primary", type: "submit"}, "Kaydet"))));
}

/* ---------- Gezi ---------- */
function validRange(a, b){
  if(!D.parseISO(a) || !D.parseISO(b)) return "Başlangıç ve bitiş tarihini seç.";
  if(D.parseISO(b) < D.parseISO(a)) return "Bitiş, başlangıçtan önce olamaz.";
  if((D.parseISO(b) - D.parseISO(a)) / 864e5 + 1 > D.MAX_DAYS) return "Bir gezi en fazla " + D.MAX_DAYS + " gün olabilir.";
  return "";
}
function applyDates(t, start, end){
  var dates = D.datesBetween(start, end), old = t.days;
  t.days = dates.map(function(dt){ return old.find(function(d){ return d.date === dt; }) || {id: D.dayIdOf(dt), date: dt, title: "", night: "", items: []}; });
  old.forEach(function(d){ if(dates.indexOf(d.date) < 0) d.items.forEach(function(id){ delete t.items[id].from; t.removed.unshift(id); }); });
  t.expenses.forEach(function(e){ if(e.day !== "pre" && dates.indexOf(e.day.slice(1, 5) + "-" + e.day.slice(5, 7) + "-" + e.day.slice(7)) < 0) e.day = "pre"; });
  t.start = start; t.end = end;
}
/* Gezi simgesi: canlı önizleme; harfler ya da gidilen ülkelerden birinin bayrağı (aynı ülkeye iki gezi harfle ayrılır) */
function TripIconField(p){
  var v = p.v, set = p.set, flags = v.countries.filter(function(c){ return A.flag(c); });
  var flag = v.flag && flags.indexOf(v.flag) > -1 ? v.flag : "", letters = v.short.trim() || D.initials(v.name || "") || "?";
  return h("div", {className: "tp-field"},
    h("span", {className: "label tp-field__label", id: "ti-l"}, "Gezi simgesi"),
    h("div", {className: "app-tripicon"},
      h("span", {className: "tp-trip__btn app-tripmark app-tripicon__pv" + (flag ? " is-flag" : ""), "aria-hidden": "true", style: {background: "var(--category-" + v.color + "-strong)"}}, flag ? A.flag(flag) : letters),
      flags.length ? h("div", {className: "app-curseg", role: "radiogroup", "aria-labelledby": "ti-l"},
        [""].concat(flags).map(function(c){
          return h("button", {key: c || "abc", type: "button", role: "radio", "aria-checked": flag === c ? "true" : "false", "aria-label": c ? D.COUNTRY[c][1] + " bayrağı" : "Harfler",
            className: c ? "is-flag" : "", onClick: function(){ set("flag", c); }}, c ? A.flag(c) : "Aa");
        })) : null,
      flag ? null : h("input", {className: "tp-input body app-tripicon__in", value: v.short, maxLength: 3, placeholder: flags.length ? "3 harf" : "En fazla 3 harf", "aria-label": "Simgedeki harfler (en fazla 3)", onChange: function(e){ set("short", e.target.value); }})),
    flags.length ? null : h("p", {className: "body-sm tp-muted", style: {margin: 0}}, "Nereye'den ülke seçersen bayrak da kullanabilirsin."));
}
function TripDialog(p){
  var t = p.kind === "trip-settings" ? A.trip() : null;
  var pre = !t && (p.page ? S.newPre : S.dialog && S.dialog.preset) || {};
  var f = useForm(t ? {name: t.name, start: t.start, end: t.end, short: t.short, color: A.COLORS[t.color % 6], currency: t.currency || "", countries: (t.countries || []).slice(), dest: (t.dest || []).slice(), flag: t.flag || ""} : {name: pre.name || "", start: pre.start || "", end: pre.end || "", short: "", color: A.COLORS[S.app.order.length % 6], currency: pre.currency || "", countries: (pre.countries || []).slice(), dest: (pre.dest || (pre.countries || []).map(function(c){ return {c: c}; })).slice(), flag: ""});
  var v = f[0], set = f[1], err = React.useState(""), del = React.useState(false), reset = React.useState(false);
  var leave = !!(t && window.TPB && !window.TPB.isOwner(t.id));
  /* sayfa olarak açıldığında: değişiklik varsa geri dönerken sorulur */
  var init = React.useRef(JSON.stringify(f[0])), leaving = React.useState(false);
  function leaveNow(){ S.newPre = null; leaving[1](false); var to = S.newBack && S.newBack !== "#yeni-gezi" ? S.newBack : "#home"; S.newBack = null; location.hash = to; }
  function goBack(e){ if(e) e.preventDefault(); if(JSON.stringify(v) !== init.current) leaving[1](true); else leaveNow(); }
  function save(e){
    e.preventDefault();
    if(!v.name.trim()){ err[1]("Gezinin adını yaz."); return; }
    var bad = validRange(v.start, v.end); if(bad){ err[1](bad); return; }
    var ci = A.COLORS.indexOf(v.color);
    if(t){ t.name = D.str(v.name.trim(), 60); t.short = D.str(v.short.trim(), 3) || D.initials(t.name); t.color = ci; t.currency = v.currency; t.countries = v.countries.slice(); t.dest = v.dest.slice(); t.flag = v.flag && v.countries.indexOf(v.flag) > -1 ? v.flag : ""; applyDates(t, v.start, v.end); A.commit(t.id); close(); A.flash("Gezi kaydedildi."); }
    else {
      var n = D.newTrip(D.str(v.name.trim(), 60), D.str(v.short.trim(), 3), v.start, v.end, ci); n.currency = v.currency; n.countries = v.countries.slice(); n.dest = v.dest.slice(); n.flag = v.flag && v.countries.indexOf(v.flag) > -1 ? v.flag : "";
      S.app.trips[n.id] = n; S.app.order.push(n.id); A.sync.markCreated(n.id); A.commit(n.id); S.newPre = null; S.newBack = null; close(); A.go("hazirlik", "", n.id);
    }
  }
  var wrap = p.page ? function(form){
    var body = h("div", {className: "app-home app-newtrip"},
      h("header", {className: "app-newtrip__head"},
        h("div", {className: "app-newtrip__title"},
          h("a", {href: "#home", className: "app-newtrip__back", "aria-label": "Geri", title: "Geri", onClick: goBack}, h(T.Icon, {name: "chevron-left", size: 26})),
          h("h1", {className: "page-title", style: {margin: 0}}, "Yeni gezi")),
        h("p", {className: "body-sm app-muted", style: {margin: 0}}, "Tarihleri girince her gün için bir sayfa açılır.")),
      form,
      leaving[0] ? h(A.Confirm, {title: "Kaydetmeden çıkılsın mı?", text: "Girdiklerin kaybolur.", yes: "Çık", onYes: leaveNow, onNo: function(){ leaving[1](false); }}) : null);
    return A.isPhone ? body : h("div", {className: "tp-shellbody app-body", "data-scroll": true}, body);
  } : function(form){
    return h(Modal, {title: t ? "Gezi ayarları" : "Yeni gezi", description: t ? t.name : "Tarihleri girince her gün için bir sayfa açılır.", width: "560px", onClose: ask}, form);
  };
  return wrap(
    h("form", {className: "app-stack", onSubmit: save},
      h(T.TextField, {label: A.req("Gezi adı"), value: v.name, placeholder: "Örn. Kapadokya bahar", maxLength: 60, autoFocus: !t && !A.isPhone, onChange: function(x){ set("name", x); err[1](""); }}),
      h(A.DateField, {label: A.req("Tarihler"), range: true, start: v.start, end: v.end, onChange: function(a, b){ set({start: a, end: b}); err[1](""); }}),
      h(A.PlacePicker, {value: v.dest, onChange: function(dest){
        var list = []; dest.forEach(function(x){ if(list.indexOf(x.c) < 0) list.push(x.c); });
        /* ilk yurt dışı ülke eklenince yerel para kendiliğinden gelir */
        var o = {countries: list}, first = list.filter(function(c){ return D.COUNTRY[c] && D.COUNTRY[c][3] !== "TL"; })[0];
        if(!v.currency && first) o.currency = D.COUNTRY[first][3];
        if(v.currency && !list.some(function(c){ return D.COUNTRY[c] && D.COUNTRY[c][3] === v.currency; }) && v.countries.some(function(c){ return D.COUNTRY[c] && D.COUNTRY[c][3] === v.currency; })) o.currency = first ? D.COUNTRY[first][3] : "";
        o.dest = dest; set(o); }}),
      h(TripIconField, {v: v, set: set}),
      h(A.Select, {label: "Yerel para", value: v.currency, options: [{label: "Yok (TL)", value: ""}].concat(D.curList({currency: v.currency, countries: v.countries}).filter(function(c){ return c !== "TL"; })), onChange: function(x){ set("currency", x); }}),
      h(T.SwatchPicker, {label: "Renk", value: v.color, onChange: function(x){ set("color", x); }}),
      err[0] ? h("p", {className: "body-sm tp-field__error", role: "alert", style:{margin:0}}, h(T.Icon, {name: "warning", size: 16}), err[0]) : null,
      t ? h("p", {className: "body-sm app-muted", style:{margin:0}}, "Tarihleri kısaltırsan dışarıda kalan günlerin planları kenar listesine taşınır.") : null,
      t && window.TPB ? h(window.TPB.Members, {tripId: t.id}) : null,
      t ? h("div", {className: "app-zone"}, h("h3", {className: "label app-muted", style:{margin:0}}, "Diğer"),
        t.geo === "georgia" ? h(F, null, reset[0] ? h(A.Confirm, {title: "Başlangıç planına dönülsün mü?", text: "Plandaki tüm değişiklikler silinir. Harcamalar ve fotoğraflar kalır.", yes: "Evet, dön", onYes: function(){ var n = D.seedGeorgia(); n.id = t.id; n.expenses = t.expenses; n.photos = t.photos; n.rate = t.rate; n.budget = t.budget; S.app.trips[t.id] = n; A.commit(t.id); close(); A.flash("Başlangıç planına dönüldü. Harcamalar ve fotoğraflar duruyor."); }, onNo: function(){ reset[1](false); }}) : null,
          h(T.Button, {variant: "ghost", size: "sm", icon: "refresh", onClick: function(){ reset[1](true); }}, "Başlangıç planına dön")) : null,
        h(F, null, del[0] ? h(A.Confirm, {title: leave ? "Geziden ayrılınsın mı?" : "Gezi silinsin mi?", text: leave ? "“" + t.name + "” listenden kalkar. Diğerleri için gezi olduğu gibi kalır." : "“" + t.name + "” ve içindeki her şey silinir. Bu geri alınamaz.", yes: leave ? "Geziden ayrıl" : "Geziyi sil", onYes: function(){ var id = t.id; delete S.app.trips[id]; S.app.order = S.app.order.filter(function(x){ return x !== id; }); A.sync.remove(id); D.saveLocal(S.app); close(); S.cur = S.app.order[0] || null; if(S.cur) A.go("tarihler"); else { location.hash = ""; A.render(); } }, onNo: function(){ del[1](false); }}) : null,
          h(T.Button, {variant: "ghost", size: "sm", icon: "trash", className: "app-btn--dangertext", onClick: function(){ del[1](true); }}, leave ? "Geziden ayrıl" : "Geziyi sil"))) : null,
      /* kaydet düğmeleri en sonda: telefonda altta sabit durur, sil düğmesi onların üstünde görünür */
      p.page ? h("div", {className: "app-pagefoot"}, h(T.Button, {variant: "primary", type: "submit", full: true}, "Geziyi oluştur"))
        : h(Foot, null, h(T.Button, {variant: "ghost", onClick: ask}, "Vazgeç"), h(T.Button, {variant: "primary", type: "submit"}, t ? "Kaydet" : "Geziyi oluştur"))));
}
A.NewTripPage = function(){ return h(TripDialog, {kind: "trip-new", page: true, key: "newtrip"}); };
function IdeaAdd(p){
  var t = A.trip(), it = t.items[p.id];
  var f = useForm({day: A.dayById(t, p.day) ? p.day : A.view().day, time: it && /\d/.test(it.time || "") ? it.time : ""});
  var v = f[0], set = f[1];
  if(!it) return null;
  function save(e){ if(e) e.preventDefault(); it.time = D.str(v.time.trim(), 40); close(); A.addToDay(t, p.id, v.day); }
  if(A.isPhone) return h(T.Sheet, {title: "“" + (it.title || "Öneri") + "”", eyebrow: "Plana ekle", placement: "bottom", onClose: ask, direction: "none",
      primaryLabel: "Plana ekle", primaryIcon: "plus", onPrimary: save, secondaryLabel: "Vazgeç", onSecondary: ask},
    h(A.DayTimePick, {t: t, id: "ia", noPre: true, day: v.day, onDay: function(x){ set("day", x); }, time: v.time, onTime: function(x){ set("time", x); }}),
    h("p", {className: "body-sm app-muted", style: {margin: 0}}, "Saatsiz seçersen günün sonuna eklenir."));
  var dayOpts = t.days.map(function(d){ return {label: A.dayLabel(t, d.id, true) + ", " + A.dayTitle(t, d), value: d.id}; });
  var body = h("form", {className: "app-stack", onSubmit: save},
    h(T.Select, {label: "Gün", value: v.day, options: dayOpts, onChange: function(x){ set("day", x); }}),
    h(T.TextField, {label: "Saat", optional: true, value: v.time, placeholder: "14:00", inputMode: "numeric", autoFocus: true, hint: "Boş bırakırsan saatsiz plan olarak günün sonuna eklenir.", onChange: function(x){ set("time", x); }}),
    h("div", {className: "app-row", style: {justifyContent: "flex-end"}}, h(T.Button, {variant: "ghost", onClick: ask}, "Vazgeç"), h(T.Button, {variant: "primary", icon: "plus", type: "submit"}, "Plana ekle")));
  return h(T.Dialog, {title: "Plana ekle", description: it.title, width: "440px", onClose: ask}, body);
}
function Activity(){
  var t = A.trip(), v = A.view(), seen = React.useState(v.seenAt || "")[0];
  React.useEffect(function(){ v.seenAt = new Date().toISOString(); A.saveViews(); A.render(); }, []);
  var body = h(A.ActivityFeed, {t: t, seenAt: seen});
  return h(T.Sheet, {title: "Son hareketler", eyebrow: t.name, placement: A.isPhone ? "bottom" : "right", onClose: ask, direction: "none"}, body);
}
/* İlk girişte bildirim izni: ortada açılan pencere. Üstte büyük canlı görsel, altında başlık ve açıklama;
   yana kayan üç sayfa neden açılacağını gösterir. iPhone'un kendi izni "Bildirimleri aç"a basınca çıkar. */
var PUSH_SLIDES = [
  {k: "chat", title: "Mesajları kaçırma", text: "Yol arkadaşların sohbete yazınca kimin hangi geziden yazdığını hemen görürsün."},
  {k: "add", title: "Eklenenlerden haberin olsun", text: "Biri harcama, plan ya da yolculuk ekleyince bildirim gelir."},
  {k: "remind", title: "Uçuşunu unutma", text: "Uçuştan 3 saat, hatırlatma istediğin planlardan 1 saat önce haber veririz."}
];
/* her sayfa kendi konusunu canlandırır: sohbet balonları, listeye düşen harcama, uçan uçak ve geri sayım */
var ROUTE = "M16 98 C 96 92, 150 30, 304 14";
function PushScene(p){
  var s = p.s, n = React.useState(0), svgRef = React.useRef(null);
  React.useEffect(function(){
    if(s.k !== "remind" || !p.on || !svgRef.current) return;
    var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var list = svgRef.current.querySelectorAll("animate, animateMotion, set");
    for(var i = 0; i < list.length; i++){ try{ if(still) list[i].endElement ? list[i].beginElementAt(-10) : null; else list[i].beginElementAt(0.5); }catch(e){} }
  }, [p.on]);
  React.useEffect(function(){
    if(s.k !== "add" || !p.on) return;
    var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(still){ n[1](450); return; }
    var raf = 0, t0 = null, tm = setTimeout(function(){
      function step(ts){ if(t0 === null) t0 = ts; var k = Math.min(1, (ts - t0) / 1000); n[1](Math.round(450 * (1 - Math.pow(1 - k, 3)))); if(k < 1) raf = requestAnimationFrame(step); }
      raf = requestAnimationFrame(step);
    }, 1300);
    return function(){ clearTimeout(tm); cancelAnimationFrame(raf); };
  }, [p.on]);
  var body;
  if(s.k === "chat") body = h("div", {className: "pp-chat"},
    h("div", {className: "pp-msg pp-in pp-a1"}, h("span", {className: "pp-av"}, "A"), h("span", {className: "pp-bub"}, h("b", null, "Ayşe"), "Yarın kaçta çıkıyoruz?")),
    h("div", {className: "pp-slot"},
      h("div", {className: "pp-msg pp-out pp-a2"}, h("span", {className: "pp-bub pp-typing"}, h("i"), h("i"), h("i"))),
      h("div", {className: "pp-msg pp-out pp-a3"}, h("span", {className: "pp-bub"}, "9'da hazırım!"))),
    h("div", {className: "pp-msg pp-in pp-a4"}, h("span", {className: "pp-av pp-av--m"}, "M"), h("span", {className: "pp-bub"}, h("b", null, "Mert"), "Kahvaltıda buluşalım")));
  else if(s.k === "add") body = h("div", {className: "pp-list"},
    h("div", {className: "pp-row pp-new"}, h("span", {className: "pp-ic"}, h(T.Icon, {name: "car", size: 18})),
      h("span", {className: "pp-t"}, h("b", null, "Taksi"), h("small", null, "Ayşe ekledi")), h("span", {className: "pp-amt"}, n[0].toLocaleString("tr-TR") + " TL")),
    h("div", {className: "pp-row"}, h("span", {className: "pp-ic"}, h(T.Icon, {name: "bed", size: 18})),
      h("span", {className: "pp-t"}, h("b", null, "Old City Apartment"), h("small", null, "Konaklama")), h("span", {className: "pp-amt"}, "2.400 TL")),
    h("div", {className: "pp-row"}, h("span", {className: "pp-ic"}, h(T.Icon, {name: "food", size: 18})),
      h("span", {className: "pp-t"}, h("b", null, "Hacapuri"), h("small", null, "Yemek")), h("span", {className: "pp-amt"}, "860 TL")));
  else body = h("div", {className: "pp-fly"},
    /* uçak izini bırakarak uçar (açılış ekranındaki gibi); sayfa görününce başlar */
    h("svg", {ref: svgRef, className: "pp-route", viewBox: "0 0 320 110", "aria-hidden": "true"},
      h("path", {className: "pp-route__line", d: ROUTE, pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1},
        h("animate", {attributeName: "stroke-dashoffset", from: "1", to: "0", begin: "indefinite", dur: "2.4s", fill: "freeze", calcMode: "spline", keyTimes: "0;1", keySplines: ".45 0 .25 1"})),
      h("g", {opacity: 0},
        h("set", {attributeName: "opacity", to: "1", begin: "indefinite", fill: "freeze"}),
        h("animateMotion", {path: ROUTE, begin: "indefinite", dur: "2.4s", fill: "freeze", rotate: "auto", calcMode: "spline", keyTimes: "0;1", keySplines: ".45 0 .25 1"}),
        h("g", {transform: "translate(-14 0) scale(.19)"}, h("path", {d: "M138 0 C138 -6 132 -8 126 -8 L84 -8 L50 -55 L35 -55 L55 -8 L22 -8 L9 -28 L-1 -28 L7 -5 L7 5 L-1 28 L9 28 L22 8 L55 8 L35 55 L50 55 L84 8 L126 8 C132 8 138 6 138 0 Z", fill: "#fff"})))),
    h("div", {className: "pp-ticket"}, h("span", {className: "pp-ic pp-ic--sol"}, h(T.Icon, {name: "plane", size: 18})),
      h("span", {className: "pp-t"}, h("b", null, "İstanbul → Kayseri"), h("small", null, "Kalkış 08:30")),
      h("span", {className: "pp-count"}, h("b", null, "3"), h("small", null, "saat kaldı"))));
  return h("div", {className: "app-pushpop__scene app-pushpop__scene--" + s.k, "aria-hidden": "true"}, body);
}
function PushAsk(){
  var B = window.TPB, busy = React.useState(false), err = React.useState(""), idx = React.useState(0), auto = React.useRef(true), track = React.useRef(null), box = React.useRef(null);
  /* bir sayfanın bildirimleri ilk görüldüğünde gelir ve orada kalır (kaydırırken kaybolmaz) */
  var seen = React.useState({0: true});
  function later(){ B.pushAskLater(); close(); }
  function on(){
    busy[1](true); err[1]("");
    B.push.enable().then(function(){ close(); A.flash("Bildirimler açık."); }, function(e){
      busy[1](false);
      if(e && (e.code === "denied" || e.code === "default")){ B.pushAskLater(); close(); return; }
      err[1](e && /key/.test(e.message || "") ? "Bildirim sunucusu henüz kurulmamış." : "Bildirimler açılamadı. Profil > Bildirimler'den tekrar deneyebilirsin.");
    });
  }
  /* sayfa geçişi yavaş ve yumuşak (tarayıcının hızlı kaydırması yerine) */
  function go(i){
    var el = track.current; if(!el) return;
    var from = el.scrollLeft, to = i * el.clientWidth, t0 = null, dur = 850;
    if(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches){ el.scrollLeft = to; return; }
    el.style.scrollSnapType = "none";
    function ease(x){ return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
    function step(ts){
      if(t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur);
      el.scrollLeft = from + (to - from) * ease(k);
      if(k < 1) requestAnimationFrame(step); else el.style.scrollSnapType = "";
    }
    requestAnimationFrame(step);
  }
  /* kendiliğinden ilerler; dokunulunca durur */
  React.useEffect(function(){
    if(box.current) box.current.focus();
    var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(still) return;
    var tm = setInterval(function(){ if(auto.current){ var el = track.current; if(!el) return; var i = Math.round(el.scrollLeft / el.clientWidth); go((i + 1) % PUSH_SLIDES.length); } }, 6000);
    return function(){ clearInterval(tm); };
  }, []);
  function onScroll(e){ var el = e.currentTarget, i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if(i !== idx[0]){ idx[1](i); if(!seen[0][i]){ var n = Object.assign({}, seen[0]); n[i] = true; seen[1](n); } } }
  function stop(){ auto.current = false; }
  return h("div", {className: "tp-scrim app-pushscrim", onMouseDown: function(e){ if(e.target === e.currentTarget) later(); }, onKeyDown: function(e){ if(e.key === "Escape"){ e.stopPropagation(); later(); } }},
    h("section", {ref: box, tabIndex: -1, role: "dialog", "aria-modal": "true", "aria-labelledby": "pushpop-t", className: "tp-dialog app-pushpop"},
      h("div", {className: "app-pushpop__bg", "aria-hidden": "true"}, h("span", {className: "app-pushpop__glow"})),
      h("div", {ref: track, className: "app-pushpop__track", onScroll: onScroll, onPointerDown: stop, onTouchStart: stop},
        PUSH_SLIDES.map(function(s, i){
          return h("div", {key: s.k, className: "app-pushpop__slide" + (i === idx[0] ? " is-on" : "") + (seen[0][i] ? " is-seen" : ""), role: "group", "aria-roledescription": "sayfa", "aria-label": (i + 1) + " / " + PUSH_SLIDES.length, "aria-hidden": i === idx[0] ? undefined : "true"},
            h(PushScene, {s: s, on: !!seen[0][i]}),
            h("div", {className: "app-pushpop__text"},
              h("h2", {id: i === idx[0] ? "pushpop-t" : undefined, className: "section-title"}, s.title),
              h("p", {className: "body-sm app-muted"}, s.text)));
        })),
      h("div", {className: "app-pushpop__dots"}, PUSH_SLIDES.map(function(s, i){
        return h("button", {key: s.k, type: "button", className: i === idx[0] ? "is-on" : "", "aria-label": (i + 1) + ". sayfa", "aria-current": i === idx[0] ? "true" : undefined, onClick: function(){ stop(); go(i); }});
      })),
      h("div", {className: "app-pushpop__acts"},
        err[0] ? h("p", {className: "body-sm tp-field__error", role: "alert", style: {margin: 0}}, err[0]) : null,
        h(T.Button, {variant: "primary", icon: "bell", full: true, onClick: on, disabled: busy[0]}, busy[0] ? "Açılıyor…" : "Bildirimleri aç"),
        h(T.Button, {variant: "ghost", full: true, onClick: later}, "Şimdi değil")),
      h("span", {className: "app-pushpop__x"}, h(T.IconButton, {icon: "close", label: "Kapat", size: "sm", onClick: later}))));
}
function TripMenu(){
  return h(T.Sheet, {title: "Geziler", placement: "bottom", onClose: ask, direction: "none"},
    h("div", {className: "app-stack"}, h("a", {href: "#home", className: A.cx("app-tile app-tile--btn", S.page === "home" && "is-current"), onClick: function(){ S.dialog = null; }},
        h("span", {className: "tp-trip__btn app-rail__home", "aria-hidden": "true"}, h(T.Icon, {name: "home", size: 22})),
        h("span", {style: {flex: 1, minWidth: 0}}, h("span", {className: "body-strong", style: {display: "block"}}, "Ana sayfa"), h("span", {className: "body-sm app-muted"}, "Gezilerin ve tatil fırsatları"))),
      S.app.order.map(function(id){
      var t = S.app.trips[id]; if(!t) return null;
      return h("div", {key: id, className: "app-triprow"}, h("a", {href: A.href(S.page, "", id), className: A.cx("app-tile app-tile--btn", id === S.cur && "is-current"), onClick: function(){ S.dialog = null; }},
        h(T.TripAvatar, {initials: A.markOf(t), label: t.name, color: A.COLORS[t.color % 6], active: id === S.cur}),
        h("span", {style:{flex:1, minWidth:0}}, h("span", {className: "body-strong", style:{display:"block"}}, t.name), h("span", {className: "body-sm app-muted"}, D.fmtRange(t.start, t.end)))),
        h(T.IconButton, {icon: "settings", label: "Gezi ayarları: " + t.name, size: "lg", onClick: function(){
          if(id !== S.cur){ try{ history.replaceState(null, "", A.href(S.page, "", id)); }catch(e){} A.route(); }
          S.dialog = {kind: "trip-settings"}; A.render(); }}));
    }),
      window.TPB && S.cur && S.app.trips[S.cur] ? h(T.Button, {variant: "outline", icon: "user", full: true, onClick: function(){ S.dialog = {kind: "people"}; A.render(); }}, "“" + S.app.trips[S.cur].name + "” gezisine kişi ekle") : null,
      h(T.Button, {variant: "primary", icon: "plus", full: true, onClick: function(){ A.newTrip(); }}, "Yeni gezi")));
}

/* Kaydetmeden çıkış sorusu: açık pencerenin üstünde */
function Discard(){
  return h(T.Dialog, {title: "Kaydetmeden çıkılsın mı?", description: "Girdiklerin kaybolur.", width: "380px", onClose: keep},
    h("div", {className: "app-discard"}, h(T.Button, {variant: "outline", className: "app-btn--dangertext", onClick: close}, "Çık"), h(T.Button, {variant: "primary", onClick: keep}, "Devam et")));
}
A.Dialogs = function(){
  var d = S.dialog;
  if(!d){ S.dirty = false; S.askClose = false; S._dlgKey = null; return null; }
  /* başka bir pencere açıldıysa değişiklik izi sıfırlanır */
  var key = d.kind + ":" + (d.id || d.newIn || "");
  if(S._dlgKey !== key){
    if(S._dlgKey){ var root = document.documentElement; root.classList.add("app-dlgswap"); clearTimeout(A._swapT); A._swapT = setTimeout(function(){ root.classList.remove("app-dlgswap"); }, 500); }
    S._dlgKey = key; S.dirty = false; S.askClose = false;
  }
  var main = h(Route), q = S.askClose ? h(Discard, {key: "discard"}) : null;
  return q ? h(F, null, main, q) : main;
};
function Route(){
  var d = S.dialog; if(!d) return null;
  var t = A.trip();
  if(d.kind === "trip-new" || d.kind === "trip-settings") return h(TripDialog, {kind: d.kind, key: d.kind});
  if(d.kind === "trip-menu") return h(TripMenu);
  if(d.kind === "push-ask" && window.TPB && window.TPB.push) return h(PushAsk);
  if(d.kind === "people" && t && window.TPB) return h(Modal, {title: "Kişiler", description: t.name, width: "480px", onClose: close}, h(window.TPB.Members, {tripId: t.id, bare: true}));
  if(d.kind === "profile"){ setTimeout(function(){ S.dialog = null; S.profBack = location.hash || "#home"; location.hash = "profil"; }, 0); return null; }
  if(d.kind === "activity" && A.trip()) return h(A.Chat);
  if(d.kind === "idea-add" && A.trip()) return h(IdeaAdd, {id: d.id, day: d.day, key: d.id});
  if(!t) return null;
  if(d.kind === "plan") return h(PlanDialog, {id: d.id, newIn: d.newIn, key: d.id || "new"});
  if(d.kind === "plan-delete"){
    var it = t.items[d.id];
    return h(T.Dialog, {title: "Kalıcı olarak silinsin mi?", description: "“" + (it ? it.title : "") + "” kenar listesinden de kalkar.", width: "440px", onClose: ask},
      h(Foot, null, h(T.Button, {variant: "ghost", onClick: ask}, "Vazgeç"), h(T.Button, {variant: "danger", icon: "trash", onClick: function(){
        var snap = A.snapshot(), w = A.whereIs(t, d.id), arr = A.listOf(t, w); arr.splice(arr.indexOf(d.id), 1); delete t.items[d.id]; A.commit(); close(); A.flash("Silindi.", function(){ A.restore(snap); }); }}, "Sil")));
  }
  if(d.kind === "transit") return h(TransitSheet, {id: d.id, day: d.day, step: d.step, key: (d.id || "new") + (d.step || 0)});
  if(d.kind === "check") return h(CheckDialog, {id: d.id, group: d.group});
  if(d.kind === "ticket") return h(A.TicketView, {id: d.id});
  if(d.kind === "keyinfo") return h(KeyInfoDialog);
  if(d.kind === "expense") return h(T.Sheet, {title: d.id ? "Harcamayı düzenle" : "Harcama ekle", placement: A.isPhone ? "bottom" : "right", onClose: ask, direction: "none"},
    h(A.ExpenseForm, {t: t, id: d.id, preset: d.preset, title: false, onDone: close}));
  if(d.kind === "photo") return h(T.Sheet, {title: "Fotoğraf", placement: "bottom", onClose: function(){ A.view().photo = null; close(); }, direction: "none"}, h(A.GaleriAside, {t: t, v: A.view(), noAdd: true}));
  return null;
};
})();

// Triplanner ana ekran widget'ı (Scriptable)
// Yaklaşan ya da sürmekte olan gezini ve sıradaki ulaşımını gösterir.
// Bu betik yalnız okur; bağlantıyı Triplanner > Profil > Ana ekran widget'ı'ndan kaldırabilirsin.

const API = "__URL__/rest/v1/rpc/widget_data";
const KEY = "__KEY__";
const TOKEN = "__TOKEN__";
const APP = "__APP__";

const AY = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const GUN = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
const ICON = {plane: "airplane", bus: "bus.fill", train: "tram.fill", car: "car.fill", taxi: "car.fill", walk: "figure.walk", border: "flag.fill", ferry: "ferry.fill"};
const WHITE = Color.white(), SOFT = new Color("#ffffff", 0.72), FAINT = new Color("#ffffff", 0.55), CYAN = new Color("#5EE0F5");
const CACHE = "triplanner-widget.json";

function parse(d){ const p = String(d || "").split("-").map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); }
function today(){ const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
function dayDiff(d){ return Math.round((parse(d) - today()) / 86400000); }
function fmtDay(d){ const x = parse(d); return x.getDate() + " " + AY[x.getMonth()]; }
function fmtRange(a, b){
  const x = parse(a), y = parse(b);
  if(x.getMonth() === y.getMonth() && x.getFullYear() === y.getFullYear()) return x.getDate() + "–" + y.getDate() + " " + AY[y.getMonth()];
  return fmtDay(a) + " – " + fmtDay(b);
}
function tripCount(t){
  const s = dayDiff(t.start);
  if(s > 1) return s + " gün kaldı";
  if(s === 1) return "Yarın başlıyor";
  if(s === 0) return "Bugün başlıyor";
  return (1 - s) + ". gün";
}
function when(n){
  if(n.at){
    const min = Math.round((new Date(n.at) - new Date()) / 60000);
    if(min <= 1) return "Şimdi";
    if(min < 60) return min + " dk sonra";
    if(min < 12 * 60){ const h = Math.floor(min / 60), m = min % 60; return h + " sa" + (m ? " " + m + " dk" : "") + " sonra"; }
  }
  const d = dayDiff(n.date);
  return d <= 0 ? "Bugün" : d === 1 ? "Yarın" : d + " gün sonra";
}
/* kısa: havalimanı kodları (küçük widget); uzun: şehir adları */
function route(n, short){
  if(short && n.mode === "plane" && n.fromCode && n.toCode) return n.fromCode + " → " + n.toCode;
  if(n.from && n.to) return n.from + " → " + n.to;
  return n.title;
}
async function load(){
  const fm = FileManager.local(), path = fm.joinPath(fm.documentsDirectory(), CACHE);
  try{
    const r = new Request(API);
    r.method = "POST";
    r.headers = {"apikey": KEY, "Content-Type": "application/json"};
    r.body = JSON.stringify({tok: TOKEN});
    r.timeoutInterval = 15;
    const j = await r.loadJSON();
    if(j && (j.trip !== undefined || j.error)){ fm.writeString(path, JSON.stringify(j)); return j; }
    throw new Error("yanıt");
  }catch(e){
    if(fm.fileExists(path)){ try{ const j = JSON.parse(fm.readString(path)); j.offline = true; return j; }catch(x){} }
    return {error: "net"};
  }
}

function text(st, s, font, color, lines){ const t = st.addText(s); t.font = font; t.textColor = color; t.lineLimit = lines || 1; t.minimumScaleFactor = 0.75; return t; }
function icon(st, name, size, color){
  const sym = SFSymbol.named(name) || SFSymbol.named("arrow.right");
  sym.applyFont(Font.semiboldSystemFont(size));
  const img = st.addImage(sym.image); img.imageSize = new Size(size + 2, size + 2); img.tintColor = color; return img;
}
function background(w){
  const g = new LinearGradient();
  g.colors = [new Color("#101A4D"), new Color("#2B1C66"), new Color("#43207F")];
  g.locations = [0, 0.6, 1];
  g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
}

function message(w, title, body){
  background(w); w.setPadding(16, 16, 16, 16);
  text(w, "TRIPLANNER", Font.semiboldSystemFont(10), FAINT);
  w.addSpacer(6);
  text(w, title, Font.boldSystemFont(16), WHITE, 2);
  w.addSpacer(4);
  text(w, body, Font.systemFont(12), SOFT, 3);
  w.addSpacer();
}

function build(d, fam){
  const w = new ListWidget();
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if(d.error === "token"){ message(w, "Bağlantı kaldırılmış", "Triplanner'da Profil > Ana ekran widget'ı bölümünden yeni betik oluştur."); return w; }
  if(d.error){ message(w, "Bağlanılamadı", "İnternet gelince widget kendiliğinden yenilenir."); return w; }
  if(!d.trip){ message(w, "Yaklaşan gezin yok", "Triplanner'da yeni bir gezi planladığında burada görünür."); w.url = APP; return w; }
  const t = d.trip, n = d.next, started = dayDiff(t.start) <= 0;
  w.url = APP + "#" + t.id + "-" + (n ? "ulasim" : "tarihler");

  if(fam === "accessoryRectangular" || fam === "accessoryInline"){
    if(fam === "accessoryInline"){ text(w, t.name + ", " + tripCount(t), Font.systemFont(12), WHITE); return w; }
    text(w, t.name, Font.boldSystemFont(14), WHITE);
    text(w, tripCount(t), Font.systemFont(12), WHITE);
    if(n) text(w, route(n, true) + ", " + when(n), Font.systemFont(12), WHITE);
    return w;
  }

  background(w);
  const small = fam === "small";
  w.setPadding(small ? 14 : 16, small ? 14 : 16, small ? 14 : 14, small ? 14 : 16);

  // üst: etiket ve geri sayım
  const top = w.addStack(); top.layoutHorizontally(); top.centerAlignContent();
  text(top, started ? "GEZİDESİN" : "YAKLAŞAN GEZİ", Font.semiboldSystemFont(10), FAINT);
  top.addSpacer();
  if(!small){
    const pill = top.addStack(); pill.backgroundColor = new Color("#5EE0F5", 0.16); pill.cornerRadius = 9; pill.setPadding(3, 8, 3, 8);
    text(pill, tripCount(t), Font.boldSystemFont(11), CYAN);
  }
  w.addSpacer(small ? 4 : 6);
  text(w, t.name, Font.boldSystemFont(small ? 16 : 19), WHITE, small ? 2 : 1);
  w.addSpacer(2);
  text(w, small ? tripCount(t) : fmtRange(t.start, t.end) + ", " + t.days + " gün", small ? Font.boldSystemFont(12) : Font.systemFont(12), small ? CYAN : SOFT);
  w.addSpacer();

  // sıradaki ulaşım
  if(!n){ text(w, "Planlı ulaşım yok", Font.systemFont(12), FAINT); }
  else if(small){
    const r = w.addStack(); r.layoutHorizontally(); r.centerAlignContent(); r.spacing = 5;
    icon(r, ICON[n.mode] || "arrow.right", 11, CYAN);
    text(r, route(n, true), Font.semiboldSystemFont(12), WHITE);
    w.addSpacer(2);
    text(w, (n.time ? n.time + ", " : "") + when(n), Font.systemFont(11), SOFT);
  } else {
    const card = w.addStack(); card.layoutVertically(); card.backgroundColor = new Color("#ffffff", 0.11); card.cornerRadius = 14; card.setPadding(9, 11, 9, 11);
    const r1 = card.addStack(); r1.layoutHorizontally(); r1.centerAlignContent(); r1.spacing = 7;
    icon(r1, ICON[n.mode] || "arrow.right", 13, CYAN);
    text(r1, route(n), Font.semiboldSystemFont(14), WHITE);
    r1.addSpacer();
    text(r1, when(n), Font.boldSystemFont(12), CYAN);
    card.addSpacer(3);
    const x = parse(n.date);
    const tail = n.carrier || n.code ? [n.carrier, n.code].filter(Boolean).join(" ") : (n.mode === "plane" && n.fromCode && n.toCode ? n.fromCode + " → " + n.toCode : "");
    text(card, fmtDay(n.date) + " " + GUN[x.getDay()] + (n.time ? ", " + n.time : "") + (tail ? ", " + tail : ""), Font.systemFont(12), SOFT);
  }
  if(d.offline){ w.addSpacer(3); text(w, "Son bilinen bilgi", Font.systemFont(9), FAINT); }
  return w;
}

const data = await load();
const fam = config.widgetFamily || "medium";
const widget = build(data, fam);
if(config.runsInWidget) Script.setWidget(widget);
else if(fam === "small") await widget.presentSmall();
else if(fam === "large") await widget.presentLarge();
else await widget.presentMedium();
Script.complete();

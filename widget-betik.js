// Triplanner ana ekran ve kilit ekranı widget'ı (Scriptable)
// Yaklaşan ya da sürmekte olan gezini ve sıradaki ulaşımını gösterir; yalnız okur.
// Görünüm Triplanner sitesinden gelir, güncellemeler için bu betiği yeniden yapıştırman gerekmez.
// Bağlantıyı Triplanner > Profil > Ana ekran widget'ı'ndan kaldırabilirsin.

const API = "__URL__/rest/v1/rpc/widget_data";
const KEY = "__KEY__";
const TOKEN = "__TOKEN__";
const APP = "__APP__";

const fm = FileManager.local(), path = fm.joinPath(fm.documentsDirectory(), "triplanner-widget-govde.js");
let code = "";
try{
  const r = new Request(APP + "widget-govde.js?t=" + Date.now());
  r.timeoutInterval = 10;
  code = await r.loadString();
  if(r.response && r.response.statusCode === 200 && code.indexOf("Triplanner widget") > -1) fm.writeString(path, code); else code = "";
}catch(e){ code = ""; }
if(!code && fm.fileExists(path)) code = fm.readString(path);

let widget;
if(code){
  const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
  widget = await new AsyncFunction("API", "KEY", "TOKEN", "APP", code)(API, KEY, TOKEN, APP);
} else {
  widget = new ListWidget();
  const t = widget.addText("Triplanner'a bağlanılamadı"); t.font = Font.semiboldSystemFont(13);
}
const fam = config.widgetFamily || "medium";
if(config.runsInWidget) Script.setWidget(widget);
else if(fam === "small") await widget.presentSmall();
else if(fam === "large") await widget.presentLarge();
else await widget.presentMedium();
Script.complete();

// Triplanner widget'ı: yaklaşan (ya da sürmekte olan) gezi ve sıradaki ulaşım.
// Ana ekran: küçük, orta, büyük (arkada gezinin çizimi ya da kapak fotoğrafı).
// Kilit ekranı: yuvarlak, dikdörtgen, saatin üstündeki satır.
// Veriyi Supabase'teki widget_data ile okur; bağlantı bilgisini uygulama App Group'a yazar.

import WidgetKit
import SwiftUI
import UIKit

private let appGroup = "group.com.mirioarch.triplanner"
private let cyan = Color(red: 0.369, green: 0.878, blue: 0.961)
private let navy = Color(red: 0.043, green: 0.063, blue: 0.188)
private let AY = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"]
private let GUN = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"]

// MARK: - Veri

struct WTrip: Codable {
    let id: String
    let name: String
    let start: String
    let end: String
    let days: Int?
    let cover: String?
}

struct WNext: Codable {
    let title: String?
    let mode: String?
    let from: String?
    let to: String?
    let fromCode: String?
    let toCode: String?
    let date: String
    let time: String?
    let at: String?
    let carrier: String?
    let code: String?
}

struct WData: Codable {
    let trip: WTrip?
    let next: WNext?
    let error: String?
}

enum WState { case ok, noConfig, noTrip, token, offline }

struct TripEntry: TimelineEntry {
    let date: Date
    let state: WState
    let data: WData?
    let cover: UIImage?
}

// MARK: - Yardımcılar

private func parseDay(_ s: String) -> Date? {
    let p = s.split(separator: "-").compactMap { Int($0) }
    guard p.count == 3 else { return nil }
    return Calendar.current.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
}

private func dayDiff(_ s: String, from now: Date) -> Int {
    guard let d = parseDay(s) else { return 0 }
    let c = Calendar.current
    return c.dateComponents([.day], from: c.startOfDay(for: now), to: c.startOfDay(for: d)).day ?? 0
}

private func fmtDay(_ s: String) -> String {
    guard let d = parseDay(s) else { return s }
    let c = Calendar.current
    return "\(c.component(.day, from: d)) \(AY[c.component(.month, from: d) - 1])"
}

private func weekday(_ s: String) -> String {
    guard let d = parseDay(s) else { return "" }
    return GUN[Calendar.current.component(.weekday, from: d) - 1]
}

private func fmtRange(_ a: String, _ b: String) -> String {
    guard let x = parseDay(a), let y = parseDay(b) else { return a + " – " + b }
    let c = Calendar.current
    if c.component(.month, from: x) == c.component(.month, from: y) && c.component(.year, from: x) == c.component(.year, from: y) {
        return "\(c.component(.day, from: x))–\(c.component(.day, from: y)) \(AY[c.component(.month, from: y) - 1])"
    }
    return fmtDay(a) + " – " + fmtDay(b)
}

private func atDate(_ n: WNext) -> Date? {
    guard let s = n.at else { return nil }
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime]
    if let d = f.date(from: s) { return d }
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f.date(from: s)
}

private func tripCount(_ t: WTrip, _ now: Date) -> String {
    let s = dayDiff(t.start, from: now)
    if s > 1 { return "\(s) gün kaldı" }
    if s == 1 { return "Yarın başlıyor" }
    if s == 0 { return "Bugün başlıyor" }
    return "\(1 - s). gün"
}

private func within24h(_ n: WNext?, _ now: Date) -> Bool {
    guard let n = n, let at = atDate(n) else { return false }
    return at.timeIntervalSince(now) < 24 * 3600
}

private func whenText(_ n: WNext, _ now: Date) -> String {
    if let at = atDate(n) {
        let min = Int((at.timeIntervalSince(now) / 60).rounded())
        if min <= 1 { return "Şimdi" }
        if min < 60 { return "\(min) dk sonra" }
        if min < 12 * 60 {
            let h = min / 60, m = min % 60
            return m > 0 ? "\(h) sa \(m) dk sonra" : "\(h) sa sonra"
        }
    }
    let d = dayDiff(n.date, from: now)
    return d <= 0 ? "Bugün" : (d == 1 ? "Yarın" : "\(d) gün sonra")
}

private func route(_ n: WNext, short: Bool) -> String {
    if short, n.mode == "plane", let a = n.fromCode, let b = n.toCode, !a.isEmpty, !b.isEmpty { return a + " → " + b }
    if let a = n.from, let b = n.to, !a.isEmpty, !b.isEmpty { return a + " → " + b }
    return n.title ?? "Yolculuk"
}

private func subLine(_ n: WNext) -> String {
    var s = fmtDay(n.date) + " " + weekday(n.date)
    if let t = n.time { s += ", " + t }
    let tail = [n.carrier, n.code].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
    if !tail.isEmpty { s += ", " + tail }
    else if n.mode == "plane", let a = n.fromCode, let b = n.toCode { s += ", " + a + " → " + b }
    return s
}

private func modeIcon(_ m: String?) -> String {
    switch m {
    case "plane": return "airplane"
    case "bus": return "bus.fill"
    case "train": return "tram.fill"
    case "walk": return "figure.walk"
    case "border": return "flag.fill"
    case "ferry": return "ferry.fill"
    default: return "car.fill"
    }
}

// MARK: - Yükleme

struct Loader {
    static func config() -> (api: String, key: String, token: String)? {
        guard let d = UserDefaults(suiteName: appGroup),
              let api = d.string(forKey: "api"), let key = d.string(forKey: "key"), let tok = d.string(forKey: "token"),
              !api.isEmpty, !key.isEmpty, !tok.isEmpty else { return nil }
        return (api: api, key: key, token: tok)
    }

    static func cached() -> WData? {
        guard let raw = UserDefaults(suiteName: appGroup)?.data(forKey: "cache") else { return nil }
        return try? JSONDecoder().decode(WData.self, from: raw)
    }

    static func coverFile(_ id: String, _ v: String) -> URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?.appendingPathComponent("kapak-\(id)-\(v).jpg")
    }

    static func load(family: WidgetFamily) async -> TripEntry {
        let now = Date()
        guard let cfg = config() else { return TripEntry(date: now, state: .noConfig, data: nil, cover: nil) }
        var data: WData? = nil
        var offline = false
        if let url = URL(string: cfg.api + "/rest/v1/rpc/widget_data") {
            var req = URLRequest(url: url, timeoutInterval: 15)
            req.httpMethod = "POST"
            req.setValue(cfg.key, forHTTPHeaderField: "apikey")
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try? JSONSerialization.data(withJSONObject: ["tok": cfg.token])
            do {
                let (raw, resp) = try await URLSession.shared.data(for: req)
                if (resp as? HTTPURLResponse)?.statusCode == 200, let d = try? JSONDecoder().decode(WData.self, from: raw) {
                    data = d
                    UserDefaults(suiteName: appGroup)?.set(raw, forKey: "cache")
                } else { offline = true }
            } catch { offline = true }
        }
        if data == nil { data = cached() }
        guard let d = data else { return TripEntry(date: now, state: .offline, data: nil, cover: nil) }
        if d.error == "token" { return TripEntry(date: now, state: .token, data: nil, cover: nil) }
        guard let trip = d.trip else { return TripEntry(date: now, state: .noTrip, data: d, cover: nil) }

        var img: UIImage? = nil
        let home = family == .systemSmall || family == .systemMedium || family == .systemLarge
        if home, let c = trip.cover, !c.isEmpty {
            let v = family == .systemMedium ? "m" : "s"
            let file = coverFile(trip.id, v)
            if !offline, let u = URL(string: cfg.api + "/storage/v1/object/public/widget/" + c + "-" + v + ".jpg?t=\(Int(now.timeIntervalSince1970 / 600))") {
                if let res = try? await URLSession.shared.data(from: u), (res.1 as? HTTPURLResponse)?.statusCode == 200, let i = UIImage(data: res.0) {
                    img = i
                    if let f = file { try? res.0.write(to: f) }
                }
            }
            if img == nil, let f = file, let raw = try? Data(contentsOf: f) { img = UIImage(data: raw) }
        }
        return TripEntry(date: now, state: .ok, data: d, cover: img)
    }
}

// MARK: - Zaman çizelgesi

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> TripEntry { sampleEntry() }

    func getSnapshot(in context: Context, completion: @escaping (TripEntry) -> Void) {
        if context.isPreview { completion(sampleEntry()); return }
        Task { completion(await Loader.load(family: context.family)) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<TripEntry>) -> Void) {
        Task {
            let e = await Loader.load(family: context.family)
            // "x dk sonra" taze kalsın: önümüzdeki iki saat için 15 dakikada bir; gece yarısı gün sayısı değişir
            var entries: [TripEntry] = []
            for i in 0..<8 {
                entries.append(TripEntry(date: e.date.addingTimeInterval(Double(i) * 15 * 60), state: e.state, data: e.data, cover: e.cover))
            }
            let midnight = Calendar.current.startOfDay(for: e.date.addingTimeInterval(24 * 3600)).addingTimeInterval(60)
            if midnight.timeIntervalSince(e.date) > 2 * 3600 {
                entries.append(TripEntry(date: midnight, state: e.state, data: e.data, cover: e.cover))
            }
            completion(Timeline(entries: entries, policy: .after(e.date.addingTimeInterval(30 * 60))))
        }
    }

    private func sampleEntry() -> TripEntry {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        let s = f.string(from: Date().addingTimeInterval(29 * 86400)), e = f.string(from: Date().addingTimeInterval(33 * 86400))
        let d = WData(trip: WTrip(id: "ornek", name: "Gürcistan Yılbaşı", start: s, end: e, days: 5, cover: nil),
                      next: WNext(title: "İstanbul → Rize-Artvin", mode: "plane", from: "İstanbul", to: "Rize-Artvin", fromCode: "IST", toCode: "RZV",
                                  date: s, time: "19:35", at: nil, carrier: "Pegasus", code: "PC2810"),
                      error: nil)
        return TripEntry(date: Date(), state: .ok, data: d, cover: nil)
    }
}

// MARK: - Görünümler

struct Backdrop: View {
    let image: UIImage?
    var body: some View {
        if let i = image {
            Image(uiImage: i).resizable().scaledToFill()
        } else {
            LinearGradient(colors: [Color(red: 0.063, green: 0.102, blue: 0.302), Color(red: 0.169, green: 0.11, blue: 0.4), Color(red: 0.263, green: 0.125, blue: 0.498)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
        }
    }
}

struct MessageView: View {
    let title: String
    let body_: String
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("TRIPLANNER").font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.6))
            Spacer(minLength: 0)
            Text(title).font(.system(size: 16, weight: .bold)).foregroundStyle(.white).lineLimit(2)
            Text(body_).font(.system(size: 12)).foregroundStyle(.white.opacity(0.75)).lineLimit(3)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct HomeView: View {
    let entry: TripEntry
    let trip: WTrip
    let family: WidgetFamily

    var body: some View {
        let now = entry.date, n = entry.data?.next, started = dayDiff(trip.start, from: now) <= 0
        let small = family == .systemSmall, large = family == .systemLarge
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center) {
                Text(started ? "GEZİDESİN" : "YAKLAŞAN GEZİ").font(.system(size: 10, weight: .semibold)).tracking(0.6).foregroundStyle(.white.opacity(0.7))
                Spacer(minLength: 4)
                if !small {
                    Text(tripCount(trip, now)).font(.system(size: 11, weight: .bold)).foregroundStyle(cyan)
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(Capsule().fill(cyan.opacity(0.18)))
                }
            }
            Text(trip.name).font(.system(size: small ? 16 : (large ? 24 : 19), weight: .bold)).foregroundStyle(.white)
                .lineLimit(small ? 2 : 1).minimumScaleFactor(0.75).padding(.top, small ? 4 : 6)
            if small {
                Text(tripCount(trip, now)).font(.system(size: 12, weight: .bold)).foregroundStyle(cyan).padding(.top, 2)
            } else {
                Text(fmtRange(trip.start, trip.end) + (trip.days.map { ", \($0) gün" } ?? "")).font(.system(size: large ? 14 : 12)).foregroundStyle(.white.opacity(0.78)).padding(.top, 2)
            }
            if large {
                Spacer(minLength: 8)
                let s = dayDiff(trip.start, from: now)
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(s > 0 ? "\(s)" : "\(1 - s).").font(.system(size: 56, weight: .bold, design: .rounded)).foregroundStyle(.white)
                    Text(s > 0 ? "gün kaldı" : "gün").font(.system(size: 16, weight: .semibold, design: .rounded)).foregroundStyle(.white.opacity(0.8))
                }
            }
            Spacer(minLength: 6)
            if let n = n {
                if small {
                    HStack(spacing: 5) {
                        Image(systemName: modeIcon(n.mode)).font(.system(size: 11, weight: .semibold)).foregroundStyle(cyan)
                        Text(route(n, short: true)).font(.system(size: 12, weight: .semibold)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.75)
                    }
                    Text((n.time.map { $0 + ", " } ?? "") + whenText(n, now)).font(.system(size: 11)).foregroundStyle(.white.opacity(0.78)).lineLimit(1).padding(.top, 2)
                } else {
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 7) {
                            Image(systemName: modeIcon(n.mode)).font(.system(size: large ? 15 : 13, weight: .semibold)).foregroundStyle(cyan)
                            Text(route(n, short: false)).font(.system(size: large ? 16 : 14, weight: .semibold)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.75)
                            Spacer(minLength: 4)
                            Text(whenText(n, now)).font(.system(size: 12, weight: .bold)).foregroundStyle(cyan).lineLimit(1)
                        }
                        Text(subLine(n)).font(.system(size: 12)).foregroundStyle(.white.opacity(0.78)).lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .padding(.horizontal, 11).padding(.vertical, large ? 12 : 9)
                    .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(entry.cover != nil ? navy.opacity(0.5) : Color.white.opacity(0.11)))
                }
            } else {
                Text("Planlı ulaşım yok").font(.system(size: 12)).foregroundStyle(.white.opacity(0.6))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct CircularView: View {
    let entry: TripEntry
    var body: some View {
        let now = entry.date
        ZStack {
            AccessoryWidgetBackground()
            if let t = entry.data?.trip {
                let n = entry.data?.next, s = dayDiff(t.start, from: now), soon = within24h(n, now)
                let big = soon ? (n?.time ?? "Bugün") : (s > 0 ? "\(s)" : "\(1 - s).")
                let unit = soon ? (dayDiff(n?.date ?? t.start, from: now) <= 0 ? "bugün" : "yarın") : "gün"
                let sym = soon ? modeIcon(n?.mode) : (s > 0 ? (n.map { modeIcon($0.mode) } ?? "suitcase.fill") : "mappin.and.ellipse")
                VStack(spacing: 0) {
                    Image(systemName: sym).font(.system(size: 11, weight: .semibold))
                    Text(big).font(.system(size: big.count > 3 ? 15 : 22, weight: .bold, design: .rounded)).minimumScaleFactor(0.6).lineLimit(1)
                    Text(unit).font(.system(size: 10, weight: .medium, design: .rounded))
                }
                .padding(4)
            } else {
                Image(systemName: "suitcase.fill").font(.system(size: 18))
            }
        }
    }
}

struct RectangularView: View {
    let entry: TripEntry
    var body: some View {
        let now = entry.date
        if let t = entry.data?.trip {
            let n = entry.data?.next, s = dayDiff(t.start, from: now), soon = within24h(n, now)
            let big = soon ? (n?.time ?? "Bugün") : (s > 0 ? "\(s)" : "\(1 - s).")
            let unit = soon ? (dayDiff(n?.date ?? t.start, from: now) <= 0 ? "bugün" : "yarın") : (s > 0 ? (s == 1 ? "gün, yarın" : "gün kaldı") : "gün")
            ZStack {
                AccessoryWidgetBackground().clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                HStack(alignment: .center, spacing: 10) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(big).font(.system(size: big.count > 3 ? 24 : 34, weight: .bold, design: .rounded)).minimumScaleFactor(0.6).lineLimit(1)
                        Text(unit).font(.system(size: 11, weight: .semibold, design: .rounded)).lineLimit(1)
                    }
                    .fixedSize()
                    VStack(alignment: .leading, spacing: 2) {
                        Text(t.name).font(.system(size: 15, weight: .bold)).lineLimit(1).minimumScaleFactor(0.75)
                        if let n = n {
                            HStack(spacing: 4) {
                                Image(systemName: modeIcon(n.mode)).font(.system(size: 11, weight: .semibold))
                                Text(route(n, short: true)).font(.system(size: 13, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.75)
                            }
                            Text(soon ? whenText(n, now) : fmtDay(n.date) + (n.time.map { " " + $0 } ?? "")).font(.system(size: 12, weight: .medium)).lineLimit(1)
                        } else {
                            Text(fmtRange(t.start, t.end)).font(.system(size: 12, weight: .medium)).lineLimit(1)
                        }
                    }
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 10).padding(.vertical, 6)
            }
        } else {
            VStack(alignment: .leading, spacing: 2) {
                Text("Triplanner").font(.system(size: 15, weight: .bold))
                Text(entry.state == .noTrip ? "Yaklaşan gezin yok" : "Uygulamayı aç ve giriş yap").font(.system(size: 12)).lineLimit(2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

struct InlineView: View {
    let entry: TripEntry
    var body: some View {
        let now = entry.date
        if let t = entry.data?.trip {
            let n = entry.data?.next
            if let n = n, dayDiff(t.start, from: now) <= 0 {
                Label(route(n, short: true) + ", " + whenText(n, now), systemImage: modeIcon(n.mode))
            } else {
                Label(t.name + ", " + tripCount(t, now), systemImage: "suitcase.fill")
            }
        } else {
            Label("Triplanner", systemImage: "suitcase.fill")
        }
    }
}

struct TriplannerWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: TripEntry

    var body: some View {
        content
            .widgetURL(link)
    }

    private var link: URL? {
        guard let t = entry.data?.trip else { return URL(string: "triplanner://home") }
        return URL(string: "triplanner://trip/\(t.id)/" + (entry.data?.next != nil ? "ulasim" : "tarihler"))
    }

    @ViewBuilder private var content: some View {
        switch family {
        case .accessoryCircular:
            CircularView(entry: entry).containerBackground(for: .widget) { Color.clear }
        case .accessoryRectangular:
            RectangularView(entry: entry).containerBackground(for: .widget) { Color.clear }
        case .accessoryInline:
            InlineView(entry: entry).containerBackground(for: .widget) { Color.clear }
        default:
            homeContent.containerBackground(for: .widget) { Backdrop(image: entry.cover) }
        }
    }

    @ViewBuilder private var homeContent: some View {
        switch entry.state {
        case .noConfig: MessageView(title: "Triplanner'ı aç", body_: "Uygulamada giriş yapınca widget yaklaşan gezini gösterir.")
        case .token: MessageView(title: "Bağlantı yenileniyor", body_: "Triplanner'ı bir kez açman yeterli.")
        case .offline: MessageView(title: "Bağlanılamadı", body_: "İnternet gelince widget kendiliğinden yenilenir.")
        case .noTrip: MessageView(title: "Yaklaşan gezin yok", body_: "Triplanner'da yeni bir gezi planladığında burada görünür.")
        case .ok:
            if let t = entry.data?.trip { HomeView(entry: entry, trip: t, family: family) }
            else { MessageView(title: "Yaklaşan gezin yok", body_: "Triplanner'da yeni bir gezi planladığında burada görünür.") }
        }
    }
}

struct TriplannerWidget: Widget {
    let kind = "TriplannerWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in
            TriplannerWidgetView(entry: entry)
        }
        .configurationDisplayName("Yaklaşan gezi")
        .description("Gezine kalan süre ve sıradaki ulaşım.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

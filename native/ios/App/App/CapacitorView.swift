import SwiftUI
import Capacitor
import AuthenticationServices
import WidgetKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TriplannerBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Uygulamanın kendi eklentisini web tarafına tanıtır.
class TriplannerBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(TriplannerNativePlugin())
    }
}

/// Uygulama ile widget arasındaki ortak alan (Xcode'da iki hedefe de App Groups olarak eklenir).
let triplannerAppGroup = "group.com.mirioarch.triplanner"

/// Web tarafının çağırdığı yerel işler:
/// - auth: Google ile girişi Apple'ın güvenli giriş penceresinde açar (Google uygulama içi tarayıcıda girişe izin vermiyor)
/// - setWidget / clearWidget: widget'ın okuma bağlantısını ortak alana yazar ya da siler
/// - reloadWidget: veriler değişince widget'ı hemen yeniler
@objc(TriplannerNativePlugin)
public class TriplannerNativePlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "TriplannerNativePlugin"
    public let jsName = "TriplannerNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "auth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWidget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearWidget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reloadWidget", returnType: CAPPluginReturnPromise)
    ]
    private var session: ASWebAuthenticationSession?

    @objc func auth(_ call: CAPPluginCall) {
        guard let s = call.getString("url"), let url = URL(string: s) else { call.reject("Adres yok"); return }
        let scheme = call.getString("scheme") ?? "triplanner"
        DispatchQueue.main.async {
            let sess = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] callback, error in
                self?.session = nil
                if let callback = callback {
                    call.resolve(["url": callback.absoluteString])
                } else if let e = error as? ASWebAuthenticationSessionError, e.code == .canceledLogin {
                    call.reject("cancel", "cancel")
                } else {
                    call.reject(error?.localizedDescription ?? "Giriş yapılamadı")
                }
            }
            sess.presentationContextProvider = self
            sess.prefersEphemeralWebBrowserSession = false
            self.session = sess
            if !sess.start() { self.session = nil; call.reject("Giriş penceresi açılamadı") }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    @objc func setWidget(_ call: CAPPluginCall) {
        guard let d = UserDefaults(suiteName: triplannerAppGroup) else { call.reject("App Group yok"); return }
        d.set(call.getString("api") ?? "", forKey: "api")
        d.set(call.getString("key") ?? "", forKey: "key")
        d.set(call.getString("token") ?? "", forKey: "token")
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func clearWidget(_ call: CAPPluginCall) {
        if let d = UserDefaults(suiteName: triplannerAppGroup) {
            ["api", "key", "token", "cache"].forEach { d.removeObject(forKey: $0) }
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func reloadWidget(_ call: CAPPluginCall) {
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}

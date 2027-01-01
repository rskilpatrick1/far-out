import UIKit
import WebKit
import SafariServices

private final class Bridge: NSObject, WKScriptMessageHandler {
    weak var owner: SkyController?
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        owner?.receive(message)
    }
}

final class SkyController: UIViewController, WKNavigationDelegate {
    private var sensors: Sensors?
    private func requestSensors(_ purpose: String) {
        if sensors == nil {
            let source = Sensors()
            source.orientation = { [weak self] in self?.view.window?.windowScene?.interfaceOrientation ?? .portrait }
            source.deliver = { [weak self] event, data in self?.send(event, data) }
            sensors = source
        }
        sensors?.request(purpose)
    }
    private var sky: WKWebView!
    private var sendingMotion = false
    private let page = Bundle.main.url(forResource: "Sky", withExtension: "html")
    private lazy var feedback = UIImpactFeedbackGenerator(style: .light)
    private let saved = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("SkySettings.json")

    override var prefersStatusBarHidden: Bool { true }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Space")
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        // Display the native window before initializing the WebKit processes.
        if sky == nil { DispatchQueue.main.async { [weak self] in self?.prepareSky() } }
    }

    private func prepareSky() {
        guard sky == nil else { return }
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let bridge = Bridge()
        bridge.owner = self
        config.userContentController.add(bridge, name: "farOut")
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("--check-sky") {
            let errors = """
            window.addEventListener('error', e => window.webkit.messageHandlers.farOut.postMessage({
                action:'probe', result:'JavaScript line '+e.lineno+': '+e.message
            }));
            """
            config.userContentController.addUserScript(WKUserScript(source: errors, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        #endif
        let web = WKWebView(frame: .zero, configuration: config)
        sky = web
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.scrollView.pinchGestureRecognizer?.isEnabled = false
        web.isOpaque = false
        web.backgroundColor = view.backgroundColor
        web.scrollView.backgroundColor = view.backgroundColor
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        loadSky()
    }

    private func loadSky() {
        guard let page else { showFailure(); return }
        sky.loadFileURL(page, allowingReadAccessTo: page)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        sensors?.stop()
        sendingMotion = false
        loadSky()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showFailure()
    }

    private func showFailure() {
        let alert = UIAlertController(title: "The sky couldn’t load", message: "The offline map is unavailable.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Retry", style: .default) { [weak self] _ in self?.loadSky() })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if let page, url == page, action.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        if action.navigationType == .linkActivated, let url, url.scheme == "https" {
            present(SFSafariViewController(url: url), animated: true)
        }
    }

    func pause() {
        sensors?.stop()
        send("pause")
    }

    func send(_ event: String, _ data: [String: Any] = [:]) {
        guard let sky else { return }
        if event == "attitude" {
            guard !sendingMotion else { return }
            sendingMotion = true
        }
        sky.callAsyncJavaScript("window.FarOutDevice?.receive(event, data)",
            arguments: ["event":event, "data":data], in: nil, in: .page) { [weak self] _ in
                if event == "attitude" { self?.sendingMotion = false }
            }
    }

    fileprivate func receive(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let page, message.webView === sky, sky.url == page,
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "ready":
            var state: [String: Any] = [:]
            if let data = try? Data(contentsOf: saved),
               let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] { state = json }
            #if DEBUG && targetEnvironment(simulator)
            state["probe"] = ProcessInfo.processInfo.arguments.contains("--check-sky")
            #endif
            send("state", state)
        case "settings":
            guard let state = body["state"] as? [String:Any],
                  let data = try? JSONSerialization.data(withJSONObject: state) else { return }
            do {
                try FileManager.default.createDirectory(at: saved.deletingLastPathComponent(), withIntermediateDirectories: true)
                try data.write(to: saved, options: [.atomic, .completeFileProtection])
            } catch { send("error", ["message":"Couldn’t save changes on this device."]) }
        case "point", "location": requestSensors(action)
        case "stop": sensors?.stop()
        case "tap": feedback.impactOccurred(intensity: 0.6)
        case "share":
            guard presentedViewController == nil, let png = body["png"] as? String,
                  png.count < 8000000, let data = Data(base64Encoded: png), let image = UIImage(data: data) else { return }
            let sheet = UIActivityViewController(activityItems: [image], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 60, width: 1, height: 1)
            present(sheet, animated: true)
        #if DEBUG && targetEnvironment(simulator)
        case "captureStatus":
            guard ProcessInfo.processInfo.arguments.contains("--check-sky") else { return }
            let path = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("captured.txt")
            if let name = try? String(contentsOf: path, encoding: .utf8) {
                sky.callAsyncJavaScript("window.finishedShot = name", arguments: ["name": name], in: nil, in: .page)
            }
        case "probe":
            guard ProcessInfo.processInfo.arguments.contains("--check-sky"), let value = body["result"] as? String else { return }
            let path = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("probe.txt")
            try? value.write(to: path, atomically: true, encoding: .utf8)
        #endif
        default: break
        }
    }
}

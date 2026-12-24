import AppKit
import SwiftUI
import WebKit

struct ContentView: View {
    @EnvironmentObject private var server: ViewerServer
    @StateObject private var browser = BrowserModel()

    var body: some View {
        Group {
            switch server.phase {
            case .idle, .starting:
                startupView
            case .ready:
                browserView
            case .failed(let message):
                failureView(message)
            }
        }
        .toolbar {
            if server.phase == .ready {
                ToolbarItemGroup(placement: .navigation) {
                    Button {
                        browser.goBack()
                    } label: {
                        Label("Back", systemImage: "chevron.left")
                    }
                    .disabled(!browser.canGoBack)

                    Button {
                        browser.goForward()
                    } label: {
                        Label("Forward", systemImage: "chevron.right")
                    }
                    .disabled(!browser.canGoForward)

                    Button {
                        browser.reload()
                    } label: {
                        Label("Reload", systemImage: "arrow.clockwise")
                    }
                }

                ToolbarItem(placement: .status) {
                    Label("Local engine", systemImage: "circle.fill")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .symbolRenderingMode(.palette)
                        .foregroundStyle(.green, .secondary)
                }
            }
        }
        .onChange(of: server.generation) {
            guard server.phase == .ready else { return }
            browser.load(server.viewerURL)
        }
    }

    private var startupView: some View {
        VStack(spacing: 18) {
            ProgressView()
                .controlSize(.large)
            Text("Starting Historia Extera")
                .font(.title2.weight(.semibold))
            Text("Preparing the local generator and world viewer…")
                .foregroundStyle(.secondary)

            if !server.log.isEmpty {
                ScrollView {
                    Text(server.log)
                        .font(.system(.caption, design: .monospaced))
                        .foregroundStyle(.secondary)
                        .textSelection(.enabled)
                        .frame(maxWidth: 720, alignment: .leading)
                }
                .frame(maxHeight: 180)
                .padding(12)
                .background(.quaternary, in: RoundedRectangle(cornerRadius: 8))
            }
        }
        .padding(36)
    }

    private var browserView: some View {
        BrowserView(model: browser)
            .onAppear {
                if browser.webView.url == nil {
                    browser.load(server.viewerURL)
                }
            }
    }

    private func failureView(_ message: String) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Label("The local viewer did not start", systemImage: "exclamationmark.triangle.fill")
                .font(.title2.weight(.semibold))
                .foregroundStyle(.orange)

            Text(message)
                .foregroundStyle(.secondary)
                .textSelection(.enabled)

            if !server.log.isEmpty {
                ScrollView {
                    Text(server.log)
                        .font(.system(.caption, design: .monospaced))
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(minHeight: 120, maxHeight: 300)
                .padding(12)
                .background(.quaternary, in: RoundedRectangle(cornerRadius: 8))
            }

            HStack {
                Button("Try Again") {
                    server.restart()
                }
                .keyboardShortcut(.defaultAction)

                if let revealLocation = server.revealLocation {
                    Button("Show Files") {
                        NSWorkspace.shared.activateFileViewerSelecting([revealLocation])
                    }
                }
            }
        }
        .frame(maxWidth: 760, alignment: .leading)
        .padding(36)
    }
}

@MainActor
final class BrowserModel: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    let webView: WKWebView

    @Published private(set) var canGoBack = false
    @Published private(set) var canGoForward = false

    override init() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        webView.navigationDelegate = self
        // Without a UI delegate WKWebView answers every confirm() with false,
        // which silently swallows the viewer's destructive-action prompts.
        webView.uiDelegate = self
        webView.allowsMagnification = true
    }

    func load(_ url: URL) {
        webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
    }

    func reload() {
        webView.reloadFromOrigin()
    }

    func goBack() {
        webView.goBack()
    }

    func goForward() {
        webView.goForward()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        updateNavigationState(webView)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        // Orogen exports use download links backed by in-memory blobs. Opening them
        // in another browser loses the blob along with the user's export.
        if navigationAction.shouldPerformDownload,
           let url = navigationAction.request.url,
           Self.isLocal(url) || url.scheme == "blob" {
            decisionHandler(.download)
            return
        }
        if navigationAction.navigationType == .linkActivated,
           let url = navigationAction.request.url,
           !Self.isLocal(url)
        {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }

        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
        let pick: (NSApplication.ModalResponse) -> Void = { result in
            guard result == .OK, let url = panel.url else {
                completionHandler(nil)
                return
            }
            // WebKit requires a fresh destination. Never delete a previous export
            // while the new download can still fail.
            let temporary = url.deletingLastPathComponent()
                .appendingPathComponent(".historia-" + UUID().uuidString)
            self.exports[ObjectIdentifier(download)] = (temporary, url)
            completionHandler(temporary)
        }
        if let window = webView.window {
            panel.beginSheetModal(for: window, completionHandler: pick)
        } else {
            pick(panel.runModal())
        }
    }

    private var exports: [ObjectIdentifier: (partial: URL, destination: URL)] = [:]

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = exports.removeValue(forKey: ObjectIdentifier(download)) else { return }
        do {
            let fm = FileManager.default
            if fm.fileExists(atPath: file.destination.path) {
                _ = try fm.replaceItemAt(file.destination, withItemAt: file.partial)
            } else {
                try fm.moveItem(at: file.partial, to: file.destination)
            }
        } catch {
            try? FileManager.default.removeItem(at: file.partial)
            NSAlert(error: error).runModal()
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file = exports.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: file.partial)
            NSAlert(error: error).runModal()
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = Self.panel(message)
        alert.addButton(withTitle: "OK")
        Self.present(alert, over: webView) { _ in completionHandler() }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = Self.panel(message)
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        Self.present(alert, over: webView) { response in
            completionHandler(response == .alertFirstButtonReturn)
        }
    }

    /// The viewer sends multi-line prompts; the first line is the question.
    private static func panel(_ message: String) -> NSAlert {
        let lines = message.split(separator: "\n", omittingEmptySubsequences: false)
        let alert = NSAlert()
        alert.messageText = String(lines.first ?? "")
        alert.informativeText = lines.dropFirst()
            .joined(separator: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return alert
    }

    private static func present(
        _ alert: NSAlert,
        over webView: WKWebView,
        then handle: @escaping (NSApplication.ModalResponse) -> Void
    ) {
        if let window = webView.window {
            alert.beginSheetModal(for: window, completionHandler: handle)
        } else {
            handle(alert.runModal())
        }
    }

    private func updateNavigationState(_ webView: WKWebView) {
        canGoBack = webView.canGoBack
        canGoForward = webView.canGoForward
    }

    private static func isLocal(_ url: URL) -> Bool {
        url.host == "127.0.0.1" || url.host == "localhost"
    }
}

struct BrowserView: NSViewRepresentable {
    let model: BrowserModel

    func makeNSView(context: Context) -> WKWebView {
        model.webView
    }

    func updateNSView(_ nsView: WKWebView, context: Context) {}
}

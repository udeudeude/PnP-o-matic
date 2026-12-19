import AppKit
import WebKit

/// Transitional native host for the SAME task-first browser interface and JS
/// processing engine. The existing AppKit editor remains available separately
/// until its project-editing capabilities are present in this unified surface.
/// This host does not reimplement trimming, imposition, or platform exports.
final class UnifiedMacApp: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
    private var window: NSWindow?
    private var previewWindows: [NSWindow] = []
    private var downloadHandlers: [AnyObject] = []

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        let configuration = WKWebViewConfiguration()
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.uiDelegate = self
        webView.navigationDelegate = self

        let frame = NSRect(x: 0, y: 0, width: 1000, height: 760)
        let main = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        main.title = "PnP-o-matic"
        main.minSize = NSSize(width: 580, height: 520)
        main.contentView = webView
        main.center()
        main.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        self.window = main

        guard let resources = Bundle.main.resourceURL else {
            showError("Application resources were not bundled.")
            return
        }
        let web = resources.appendingPathComponent("web", isDirectory: true)
        let entry = web.appendingPathComponent("index.html")
        guard FileManager.default.fileExists(atPath: entry.path) else {
            showError("The PnP-o-matic interface is missing from this build.")
            return
        }
        webView.loadFileURL(entry, allowingReadAccessTo: web)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    private func showError(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "PnP-o-matic could not start"
        alert.informativeText = message
        alert.alertStyle = .critical
        alert.runModal()
    }

    // WKWebView does not automatically grant directory selection in every
    // macOS version. Honor both ordinary and multi-file/directory inputs.
    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let picker = NSOpenPanel()
        picker.canChooseFiles = true
        picker.canChooseDirectories = parameters.allowsDirectories
        picker.allowsMultipleSelection = parameters.allowsMultipleSelection
        picker.begin { answer in
            completionHandler(answer == .OK ? picker.urls : nil)
        }
    }

    // The web interface links to actual generated print PDFs in a new tab.
    // Provide a native preview window instead of discarding target=_blank.
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        guard navigationAction.targetFrame == nil else { return nil }
        if let url = navigationAction.request.url,
            let scheme = url.scheme?.lowercased(),
            scheme == "https" || scheme == "http" {
            NSWorkspace.shared.open(url)
            return nil
        }
        let preview = WKWebView(frame: .zero, configuration: configuration)
        preview.uiDelegate = self
        preview.navigationDelegate = self
        let popup = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 820, height: 700),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        popup.title = "PnP-o-matic Preview"
        popup.contentView = preview
        popup.center()
        popup.makeKeyAndOrderFront(nil)
        previewWindows.append(popup)
        return preview
    }

    // Blob URL downloads require a native save destination in WebKit.
    // The browser engine creates the exact same bytes on Mac and on the web.
    @available(macOS 11.3, *)
    func webView(_ webView: WKWebView,
        navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        attach(download)
    }

    @available(macOS 11.3, *)
    func webView(_ webView: WKWebView,
        navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        attach(download)
    }

    @available(macOS 11.3, *)
    private func attach(_ download: WKDownload) {
        let handler = UnifiedDownloadHandler()
        downloadHandlers.append(handler)
        download.delegate = handler
    }
}

@available(macOS 11.3, *)
private final class UnifiedDownloadHandler: NSObject, WKDownloadDelegate {
    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.canCreateDirectories = true
        panel.begin { result in
            completionHandler(result == .OK ? panel.url : nil)
        }
    }
}

let application = NSApplication.shared
let delegate = UnifiedMacApp()
application.delegate = delegate
application.run()

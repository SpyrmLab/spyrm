// SPDX-License-Identifier: MIT
// A private window onto the bundled, loopback-only lab. No JS-to-native bridge.
import AppKit
import WebKit

final class LabWindow: NSObject, NSApplicationDelegate, NSWindowDelegate,
                       WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private let runner = Process()
    private let input = Pipe()
    private var window: NSWindow!
    private var view: WKWebView!
    private var port: Int?
    private var quitting = false
    private var verified = false
    private var checkingLibrary = false
    private let check = CommandLine.arguments.contains("--launch-check")
    private var transfers: [ObjectIdentifier: WKDownload] = [:]

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        view.underPageBackgroundColor = NSColor(srgbRed: 0.02, green: 0.05, blue: 0.10, alpha: 1)
        let bounds = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1240, height: 860)
        let size = NSRect(x: 0, y: 0, width: min(1376,bounds.width*0.92), height: min(870,bounds.height*0.88))
        window = NSWindow(contentRect: size, styleMask: [.titled,.closable,.miniaturizable,.resizable],
                          backing: .buffered, defer: false)
        window.title = "Spyrm"
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 420,height: 440)
        window.contentView = view
        window.center()
        menu()
        if !check {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        guard let res = Bundle.main.resourceURL, let exe = Bundle.main.executableURL else { fail(); return }
        NSApp.applicationIconImage = NSImage(contentsOf: res.appendingPathComponent("Spyrm.icns"))
        let pipe = Pipe()
        runner.executableURL = exe.deletingLastPathComponent().appendingPathComponent("node")
        runner.arguments = [res.appendingPathComponent("lab/desktop/start.mjs").path, "--app"] + (check ? ["--temporary"] : [])
        runner.currentDirectoryURL = res
        let keys = ["HOME","TMPDIR","LANG","USER","LOGNAME","LC_ALL"]
        runner.environment = ProcessInfo.processInfo.environment.filter {keys.contains($0.key)}
            .merging(["PATH":"/usr/bin:/bin:/usr/sbin:/sbin",
                      "SPYRM_VISION":exe.deletingLastPathComponent().appendingPathComponent("SpyrmVision").path,
                      "SPYRM_LOCAL_TOOLS":"1"]) { _,v in v }
        runner.standardInput = input
        runner.standardOutput = pipe
        runner.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if self.quitting { NSApp.reply(toApplicationShouldTerminate: true) }
                else { self.fail() }
            }
        }
        do { try runner.run() } catch { fail(); return }
        DispatchQueue.global().async { [self] in
            var first = Data()
            while first.count < 240 {
                let next = pipe.fileHandleForReading.availableData
                if next.isEmpty { return }
                first.append(next)
                if first.contains(10) { break }
            }
            let line = String(decoding: first.prefix(while: {$0 != 10}), as: UTF8.self)
            DispatchQueue.main.async { [weak self] in
                guard let self = self, !self.quitting else { return }
                guard let url = URL(string: line), url.scheme == "http", url.host == "127.0.0.1",
                      let number = url.port, url.path.hasPrefix("/launch/") else { self.fail(); return }
                self.port = number
                self.view.load(URLRequest(url: url))
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now()+25) { [weak self] in
            if let self = self, !self.quitting && (self.port == nil || self.check) { self.fail() }
        }
    }
    private func menu() {
        let bar = NSMenu()
        func section(_ name:String, _ entries:[(String,Selector,String)]) {
            let entry = bar.addItem(withTitle:name, action:nil, keyEquivalent:"")
            let sub = NSMenu(title:name)
            entry.submenu = sub
            for (label,key,shortcut) in entries { sub.addItem(withTitle:label, action:key, keyEquivalent:shortcut) }
        }
        section("Spyrm", [("About Spyrm",#selector(NSApplication.orderFrontStandardAboutPanel(_:)),""),
                           ("Hide Spyrm",#selector(NSApplication.hide(_:)),"h"),
                           ("Quit Spyrm",#selector(NSApplication.terminate(_:)),"q")])
        section("Edit", [("Undo",Selector(("undo:")),"z"),("Redo",Selector(("redo:")),"Z"),
                         ("Cut",#selector(NSText.cut(_:)),"x"),("Copy",#selector(NSText.copy(_:)),"c"),
                         ("Paste",#selector(NSText.paste(_:)),"v"),("Select All",#selector(NSText.selectAll(_:)),"a")])
        section("View", [("Back",#selector(back), "["),("Forward",#selector(forward),"]"),
                         ("Reload",#selector(refresh),"r"),("Close",#selector(NSWindow.performClose(_:)),"w")])
        NSApp.mainMenu = bar
    }
    @objc private func refresh(){ view.reload() }
    @objc private func back(){ if view.canGoBack { view.goBack() } }
    @objc private func forward(){ if view.canGoForward { view.goForward() } }
    private func local(_ url:URL?) -> Bool {
        guard let url = url else { return false }
        return url.scheme=="http" && url.host=="127.0.0.1" && port != nil && url.port==port
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if action.shouldPerformDownload && (local(url) || url?.scheme == "blob") {
            decisionHandler(.download); return
        }
        if local(url) { decisionHandler(.allow); return }
        if action.navigationType == .linkActivated, let url = url, url.scheme == "https" {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let attachment = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField:"Content-Disposition")?.hasPrefix("attachment") == true
        decisionHandler(attachment ? .download : .allow)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { keep(download) }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { keep(download) }
    private func keep(_ download: WKDownload) {
        transfers[ObjectIdentifier(download)] = download
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
        panel.beginSheetModal(for: window) { answer in
            completionHandler(answer == .OK ? panel.url : nil)
        }
    }
    func downloadDidFinish(_ download: WKDownload) { transfers.removeValue(forKey:ObjectIdentifier(download)) }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        transfers.removeValue(forKey:ObjectIdentifier(download))
        if (error as NSError).code != NSURLErrorCancelled && !quitting {
            NSAlert(error:error).beginSheetModal(for:window)
        }
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard frame.isMainFrame && local(frame.request.url) else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.beginSheetModal(for:window){ answer in completionHandler(answer == .OK ? panel.urls : nil) }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard local(frame.request.url) else { completionHandler(false); return }
        let alert=NSAlert()
        alert.messageText=message
        alert.addButton(withTitle:"OK")
        alert.addButton(withTitle:"Cancel")
        alert.beginSheetModal(for:window) { completionHandler($0 == .alertFirstButtonReturn) }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if check { probe() }
    }
    private func probe() {
        guard check, !quitting, !verified else { return }
        // The temporary profile needs no installed model or external network.
        let lab = "!!document.querySelector('#specimen') && !!document.querySelector('a[href=\"/library\"]') && !document.documentElement.dataset.opening"
        let library = """
        (() => {
          if (location.pathname !== '/library' || !document.documentElement.hasAttribute('data-desktop') ||
              !document.querySelector('#library-desk:not([hidden])')) return false
          if (!window.spyrmFieldTest) {
            window.spyrmFieldTest = true
            document.getElementById('example').click()
          }
          const citation = document.querySelector('.turn .citation')
          if (!citation) return false
          if (!document.getElementById('reader').open) citation.click()
          return !!document.querySelector('#reader[open] #source-view mark') &&
            document.getElementById('catalog').childElementCount >= 6
        })()
        """
        view.evaluateJavaScript(checkingLibrary ? library : lab) { value, _ in
            if self.quitting || self.verified { return }
            if (value as? Bool) != true {
                DispatchQueue.main.asyncAfter(deadline: .now()+0.25) { self.probe() }
            } else if !self.checkingLibrary {
                guard let port = self.port, let url = URL(string: "http://127.0.0.1:\(port)/library") else {
                    self.fail()
                    return
                }
                self.checkingLibrary = true
                self.view.load(URLRequest(url: url))
            } else {
                self.verified = true
                print("Spyrm window loaded · Library, catalog and source passage checked")
                NSApp.terminate(nil)
            }
        }
    }
    private func fail() {
        if quitting { return }
        if !check {
            let alert=NSAlert()
            alert.messageText="The local lab stopped"
            alert.informativeText="Check that Spyrm is not already open and that your account has free space. Relaunch the app to try again."
            alert.runModal()
        } else { print("Spyrm window check failed") }
        NSApp.terminate(nil)
    }
    func applicationWillTerminate(_ notification: Notification) {
        if check && !verified { exit(EXIT_FAILURE) }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        quitting = true
        if !runner.isRunning { return .terminateNow }
        input.fileHandleForWriting.closeFile()
        DispatchQueue.main.asyncAfter(deadline: .now()+6) { if self.runner.isRunning {self.runner.terminate()} }
        return .terminateLater
    }
}
let app=NSApplication.shared
let delegate=LabWindow()
app.setActivationPolicy(CommandLine.arguments.contains("--launch-check") ? .accessory : .regular)
app.delegate=delegate
app.run()

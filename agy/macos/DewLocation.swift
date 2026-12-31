// macOS native one-time location consent dialog for Morning Dew (rhinelab-dew).
// Adapted from LeafVein agy/plugin/native/LocationDialog.ps1 (MIT).
// Shows a Rhine Lab styled AppKit dialog. Requests CoreLocation only after
// explicit click on "允许本次定位", rounds coordinates to 0.1 deg, and prints JSON.

import AppKit
import CoreLocation
import Foundation

struct LocationResult: Encodable {
    let status: String
    let lat10: Int?
    let lon10: Int?
}

func colorHex(_ hex: UInt32) -> NSColor {
    let r = CGFloat((hex >> 16) & 0xFF) / 255.0
    let g = CGFloat((hex >> 8) & 0xFF) / 255.0
    let b = CGFloat(hex & 0xFF) / 255.0
    return NSColor(srgbRed: r, green: g, blue: b, alpha: 1.0)
}

final class DewLocationApp: NSObject, NSApplicationDelegate, NSWindowDelegate, CLLocationManagerDelegate {
    private let dark: Bool
    private var window: NSWindow!
    private var noteLabel: NSTextField!
    private var allowButton: NSButton!
    private var cancelButton: NSButton!
    private var manager: CLLocationManager?
    private var timer: Timer?
    private var phase = "prompt"
    private var deadline = Date().addingTimeInterval(90)
    private(set) var result = LocationResult(status: "cancelled", lat10: nil, lon10: nil)
    private var finished = false

    init(dark: Bool) {
        self.dark = dark
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        buildWindow()
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        if CommandLine.arguments.contains("--report-shown") && window.isVisible {
            print("shown")
            fflush(stdout)
        }
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            self?.tick()
        }
    }

    private func buildWindow() {
        let paper = colorHex(dark ? 0x1F1F1F : 0xFFFEFA)
        let ink = colorHex(dark ? 0xEEEEEC : 0x272923)
        let muted = colorHex(dark ? 0xC0C1BD : 0x5E6259)
        let accent = colorHex(dark ? 0xFF9D52 : 0xBF5215)

        let rect = NSRect(x: 0, y: 0, width: 440, height: 244)
        let w = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable],
            backing: .buffered,
            defer: false
        )
        w.title = "晨露  ·  日出日落"
        w.isReleasedWhenClosed = false
        w.delegate = self
        w.level = .floating
        w.backgroundColor = paper
        w.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)

        let content = NSView(frame: rect)
        content.wantsLayer = true
        content.layer?.backgroundColor = paper.cgColor
        w.contentView = content

        func makeLabel(_ text: String, frame: NSRect, size: CGFloat, weight: NSFont.Weight, color: NSColor) -> NSTextField {
            let lbl = NSTextField(wrappingLabelWithString: text)
            lbl.frame = frame
            lbl.font = NSFont.systemFont(ofSize: size, weight: weight)
            lbl.textColor = color
            lbl.isEditable = false
            lbl.isSelectable = false
            lbl.drawsBackground = false
            lbl.isBezeled = false
            content.addSubview(lbl)
            return lbl
        }

        _ = makeLabel("RHINE LAB     /     日照设置", frame: NSRect(x: 24, y: 202, width: 392, height: 20), size: 11, weight: .semibold, color: accent)
        _ = makeLabel("允许晨露使用当前位置吗？", frame: NSRect(x: 24, y: 164, width: 392, height: 30), size: 17, weight: .semibold, color: ink)
        _ = makeLabel("仅向 macOS 请求一次位置，用来计算日出和日落。\n本机只保留取整到 0.1° 的坐标，不持续跟踪。", frame: NSRect(x: 24, y: 108, width: 392, height: 48), size: 13, weight: .regular, color: ink)
        noteLabel = makeLabel("也可以不用定位，直接在菜单中选择城市。", frame: NSRect(x: 24, y: 74, width: 392, height: 24), size: 12, weight: .regular, color: muted)

        cancelButton = NSButton(title: "不用定位", target: self, action: #selector(onCancel))
        cancelButton.frame = NSRect(x: 174, y: 22, width: 110, height: 34)
        cancelButton.bezelStyle = .rounded
        cancelButton.keyEquivalent = "\u{1b}"
        content.addSubview(cancelButton)

        allowButton = NSButton(title: "允许本次定位", target: self, action: #selector(onAllow))
        allowButton.frame = NSRect(x: 292, y: 22, width: 124, height: 34)
        allowButton.bezelStyle = .rounded
        content.addSubview(allowButton)

        w.initialFirstResponder = cancelButton
        self.window = w
    }

    private func complete(_ res: LocationResult) {
        if finished { return }
        finished = true
        result = res
        timer?.invalidate()
        timer = nil
        manager?.stopUpdatingLocation()
        manager?.delegate = nil
        manager = nil
        window?.close()
        NSApp.stop(nil)
    }

    private func tick() {
        if Date() > deadline {
            complete(LocationResult(status: "timeout", lat10: nil, lon10: nil))
        }
    }

    @objc private func onCancel() {
        complete(LocationResult(status: "cancelled", lat10: nil, lon10: nil))
    }

    func windowWillClose(_ notification: Notification) {
        if !finished {
            complete(LocationResult(status: "cancelled", lat10: nil, lon10: nil))
        }
    }

    @objc private func onAllow() {
        guard phase == "prompt" else { return }
        phase = "permission"
        allowButton.isEnabled = false
        cancelButton.title = "取消"
        noteLabel.stringValue = "正在等待 macOS 授权…"
        deadline = Date().addingTimeInterval(45)

        if !CLLocationManager.locationServicesEnabled() {
            complete(LocationResult(status: "unavailable", lat10: nil, lon10: nil))
            return
        }

        let lm = CLLocationManager()
        lm.delegate = self
        lm.desiredAccuracy = kCLLocationAccuracyThreeKilometers
        self.manager = lm

        handleAuthStatus(lm.authorizationStatus, fromInit: true)
    }

    private func handleAuthStatus(_ status: CLAuthorizationStatus, fromInit: Bool) {
        switch status {
        case .denied, .restricted:
            complete(LocationResult(status: "denied", lat10: nil, lon10: nil))
        case .authorized, .authorizedAlways:
            if phase != "position" {
                phase = "position"
                noteLabel.stringValue = "正在获取本次位置…"
                deadline = Date().addingTimeInterval(20)
                manager?.requestLocation()
            }
        case .notDetermined:
            if fromInit {
                manager?.requestWhenInUseAuthorization()
                manager?.requestLocation()
            }
        @unknown default:
            complete(LocationResult(status: "unavailable", lat10: nil, lon10: nil))
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard phase == "permission" || phase == "position" else { return }
        handleAuthStatus(manager.authorizationStatus, fromInit: false)
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last else { return }
        let lat = loc.coordinate.latitude
        let lon = loc.coordinate.longitude
        if lat.isNaN || lon.isNaN || abs(lat) > 90 || abs(lon) > 180 || loc.horizontalAccuracy < 0 || loc.horizontalAccuracy > 100_000 {
            complete(LocationResult(status: "unavailable", lat10: nil, lon10: nil))
            return
        }
        let lat10 = Int((lat * 10.0).rounded())
        let lon10 = Int((lon * 10.0).rounded())
        complete(LocationResult(status: "ok", lat10: lat10, lon10: lon10))
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        let nsErr = error as NSError
        if nsErr.domain == kCLErrorDomain {
            if nsErr.code == CLError.denied.rawValue {
                complete(LocationResult(status: "denied", lat10: nil, lon10: nil))
                return
            }
            if nsErr.code == CLError.locationUnknown.rawValue {
                return
            }
        }
        complete(LocationResult(status: "unavailable", lat10: nil, lon10: nil))
    }
}

let args = CommandLine.arguments
if args.contains("--inspect") {
    let available = CLLocationManager.locationServicesEnabled()
    print("{\"inspect\":true,\"locationServicesEnabled\":\(available)}")
    fflush(stdout)
    exit(0)
}

let isDark = args.contains("--dark") || args.contains("-Dark")
let app = NSApplication.shared
let delegate = DewLocationApp(dark: isDark)
app.delegate = delegate
app.run()

if let data = try? JSONEncoder().encode(delegate.result), let json = String(data: data, encoding: .utf8) {
    print(json)
    fflush(stdout)
} else {
    print("{\"status\":\"unavailable\"}")
    fflush(stdout)
}
exit(0)

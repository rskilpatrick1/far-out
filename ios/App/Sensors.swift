import CoreLocation
import CoreMotion
import UIKit

// A single rounded location fix. No background monitoring.
final class Sensors: NSObject, CLLocationManagerDelegate {
    private let location = CLLocationManager()
    private let motion = CMMotionManager()
    private var pending: String?
    private var deadline: Timer?
    var deliver: ((String, [String: Any]) -> Void)?
    var orientation: () -> UIInterfaceOrientation = { .portrait }

    override init() {
        super.init()
        location.delegate = self
        location.desiredAccuracy = kCLLocationAccuracyKilometer
    }

    func request(_ purpose: String) {
        stop()
        pending = purpose
        if purpose == "point" && (!motion.isDeviceMotionAvailable ||
            !CMMotionManager.availableAttitudeReferenceFrames().contains(.xTrueNorthZVertical)) {
            fail("Live pointing needs a compass and motion sensors. Drag to explore the sky instead.")
            return
        }
        authorize()
    }

    private func authorize() {
        guard pending != nil else { return }
        switch location.authorizationStatus {
        case .notDetermined:
            location.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse:
            guard deadline == nil else { return }
            deadline = Timer.scheduledTimer(withTimeInterval: 18, repeats: false) { [weak self] _ in
                self?.fail("Couldn’t locate you. Try again outdoors or choose a city.")
            }
            location.requestLocation()
        default:
            fail("Location is off. Choose a city or allow location in Settings.")
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if motion.isDeviceMotionActive && manager.authorizationStatus != .authorizedWhenInUse &&
            manager.authorizationStatus != .authorizedAlways {
            fail("Location access ended.")
        } else { authorize() }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if pending != nil { fail("Couldn’t locate you. You can still choose a city.") }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let purpose = pending, let fix = locations.last else { return }
        guard fix.horizontalAccuracy >= 0, abs(fix.timestamp.timeIntervalSinceNow) < 300 else {
            fail("Location is out of date. Try again shortly.")
            return
        }
        pending = nil
        deadline?.invalidate()
        deadline = nil
        let lat = (fix.coordinate.latitude * 100).rounded() / 100
        let lon = (fix.coordinate.longitude * 100).rounded() / 100
        deliver?(purpose, ["lat":lat, "lon":lon])
        if purpose == "point" { startPointing() }
    }

    private func startPointing() {
        motion.deviceMotionUpdateInterval = 1.0 / 30
        motion.showsDeviceMovementDisplay = true
        deadline = Timer.scheduledTimer(withTimeInterval: 20, repeats: false) { [weak self] _ in
            self?.fail("Compass unavailable. Move away from magnets and try again.")
        }
        motion.startDeviceMotionUpdates(using: .xTrueNorthZVertical, to: .main) { [weak self] sample, error in
            guard let self, self.motion.isDeviceMotionActive else { return }
            guard let sample, error == nil else {
                self.fail("Motion is unavailable. Check Motion & Fitness permission in Settings.")
                return
            }
            self.deadline?.invalidate()
            self.deadline = nil
            // Device axes in north, west, up. Look through the back of the phone.
            let r = sample.attitude.rotationMatrix
            let forward = [-r.m31, -r.m32, -r.m33]
            let up: [Double]
            switch self.orientation() {
            case .landscapeLeft: up = [-r.m11, -r.m12, -r.m13]
            case .landscapeRight: up = [r.m11, r.m12, r.m13]
            case .portraitUpsideDown: up = [-r.m21, -r.m22, -r.m23]
            default: up = [r.m21, r.m22, r.m23]
            }
            self.deliver?("attitude", ["forward":forward, "up":up,
                "uncertain":sample.magneticField.accuracy.rawValue < 1])
        }
    }

    private func fail(_ message: String) {
        stop()
        deliver?("error", ["message":message])
    }

    func stop() {
        deadline?.invalidate()
        deadline = nil
        pending = nil
        location.stopUpdatingLocation()
        motion.stopDeviceMotionUpdates()
    }
}

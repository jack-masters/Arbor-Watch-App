import Foundation
import WatchConnectivity

struct AssignmentItem: Codable, Identifiable {
    var id: String
    var title: String
    var dueDate: String?
    var description: String?
}

struct CalendarLesson: Codable, Identifiable {
    var id: String
    var title: String
    var start: String?
    var end: String?
    var location: String?
}

struct WatchPayload: Codable {
    var calendar: [CalendarLesson]
    var assignments: [AssignmentItem]
}

final class WatchViewModel: NSObject, ObservableObject, WCSessionDelegate {
    static let shared = WatchViewModel()

    @Published var assignments: [AssignmentItem] = []
    @Published var calendar: [CalendarLesson] = []
    @Published var nextLesson: CalendarLesson?

    private let storageKey = "arbor_watch_payload_v1"

    override init() {
        super.init()
        loadPersistedPayload()
        activateSession()
    }

    private func activateSession() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        session.delegate = self
        session.activate()
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String : Any]) {
        handleIncomingContext(applicationContext)
    }

    private func handleIncomingContext(_ context: [String: Any]) {
        let payloadObject = (context["data"] as? [String: Any]) ?? context

        guard JSONSerialization.isValidJSONObject(payloadObject),
              let data = try? JSONSerialization.data(withJSONObject: payloadObject) else {
            return
        }

        guard let decoded = try? JSONDecoder().decode(WatchPayload.self, from: data) else {
            return
        }

        DispatchQueue.main.async {
            self.assignments = decoded.assignments
            self.calendar = decoded.calendar
            self.nextLesson = self.computeNextLesson(from: decoded.calendar)
            self.persistPayload(decoded)
        }
    }

    private func computeNextLesson(from lessons: [CalendarLesson]) -> CalendarLesson? {
        let now = Date()

        let upcoming = lessons
            .compactMap { lesson -> (CalendarLesson, Date)? in
                guard let start = lesson.start, let date = ISO8601DateFormatter().date(from: start) else {
                    return nil
                }
                return (lesson, date)
            }
            .filter { $0.1 >= now }
            .sorted { $0.1 < $1.1 }

        return upcoming.first?.0
    }

    private func persistPayload(_ payload: WatchPayload) {
        guard let data = try? JSONEncoder().encode(payload) else { return }
        UserDefaults.standard.set(data, forKey: storageKey)
    }

    private func loadPersistedPayload() {
        guard let data = UserDefaults.standard.data(forKey: storageKey),
              let payload = try? JSONDecoder().decode(WatchPayload.self, from: data) else {
            return
        }

        assignments = payload.assignments
        calendar = payload.calendar
        nextLesson = computeNextLesson(from: payload.calendar)
    }
}

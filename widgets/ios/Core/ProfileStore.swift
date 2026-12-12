import Foundation

enum ProfileStore {
    static let widgetKind = "BloomverseCompanion"
    private static let observationLock = NSLock()

    private struct Observation: Codable {
        let generation: UUID
        let anchor: Date
        let slot: Int
    }

    private static var directory: URL? {
        guard let identifier = Bundle.main.object(forInfoDictionaryKey: "BloomverseAppGroup") as? String else {
            return nil
        }
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: identifier)
    }

    static func load() throws -> [WidgetProfile] {
        guard let url = directory?.appendingPathComponent("widget-profiles-v1.json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        do {
            return try JSONDecoder().decode([WidgetProfile].self, from: Data(contentsOf: url))
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            return []
        }
    }

    static func save(_ profiles: [WidgetProfile]) throws {
        guard let url = directory?.appendingPathComponent("widget-profiles-v1.json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        try JSONEncoder().encode(profiles).write(to: url, options: .atomic)
    }

    static func schedule(for profile: WidgetProfile, now: Date, record: Bool) -> (anchor: Date, slot: Int) {
        observationLock.lock()
        defer { observationLock.unlock() }

        let url = directory?.appendingPathComponent("timeline-\(profile.id.uuidString).json")
        let existing = url
            .flatMap { try? Data(contentsOf: $0) }
            .flatMap { try? JSONDecoder().decode(Observation.self, from: $0) }
        let current = existing.flatMap { $0.generation == profile.generation ? $0 : nil }
        let anchor = current?.anchor ?? profile.anchor ?? now
        let slot = max(current?.slot ?? 0, PhraseSchedule.slotNumber(anchor: anchor, now: now))

        if record, let url, current?.slot != slot,
           let data = try? JSONEncoder().encode(Observation(generation: profile.generation, anchor: anchor, slot: slot)) {
            try? data.write(to: url, options: .atomic)
        }
        return (anchor, slot)
    }
}

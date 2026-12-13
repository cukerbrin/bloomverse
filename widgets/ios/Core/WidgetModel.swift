import Foundation

enum Plant: String, CaseIterable, Codable, Identifiable {
    case fred, bella, spike, monti, sana, ivy, zizi, lily, arlo, curly, gera
    var id: String { rawValue }
}

struct TextPair: Decodable {
    let ru: String
    let en: String

    func localized(_ locale: Locale) -> String {
        locale.language.languageCode?.identifier == "ru" ? ru : en
    }
}

struct Catalog: Decodable {
    struct Character: Decodable {
        let id: Plant
        let name: TextPair
        let species: TextPair
        let lines: [TextPair]
    }

    let version: Int
    let characters: [Character]

    static func load(bundle: Bundle = .main) -> Catalog? {
        guard let url = bundle.url(forResource: "catalog", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let catalog = try? JSONDecoder().decode(Catalog.self, from: data),
              catalog.version == 1 else { return nil }
        return catalog
    }

    func character(_ plant: Plant) -> Character? {
        characters.first { $0.id == plant }
    }
}

struct GardenProjection: Codable {
    // Only the freshness marker is shared with the extension. A nil marker means access ended.
    static let lifetime: TimeInterval = 7 * 24 * 3_600
    let verifiedAt: Date?

    var expiresAt: Date? { verifiedAt?.addingTimeInterval(Self.lifetime) }
}

struct WidgetProfile: Codable, Identifiable {
    var id = UUID()
    var name: String
    var plant: Plant?
    var phrasesEnabled = true
    var anchor: Date? = nil
    var generation = UUID()

    var garden: GardenProjection? = nil

    func displayPlant(at date: Date) -> Plant? {
        guard let garden else { return plant }
        guard let expiresAt = garden.expiresAt, date < expiresAt else { return nil }
        return plant
    }

    mutating func setPhrases(_ enabled: Bool, now: Date = Date()) {
        guard phrasesEnabled != enabled else { return }
        phrasesEnabled = enabled
        anchor = now
        generation = UUID()
    }
}

enum WidgetLink {
    static func url(for id: UUID?) -> URL {
        var url = URLComponents()
        url.scheme = "bloomverse-widget"
        url.host = "settings"
        url.path = id.map { "/" + $0.uuidString } ?? ""
        return url.url!
    }

    static func profileID(from url: URL) -> UUID? {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme == "bloomverse-widget", parts.host == "settings",
              parts.query == nil, parts.fragment == nil, parts.user == nil,
              parts.password == nil, parts.port == nil,
              parts.path.hasPrefix("/") else { return nil }
        return UUID(uuidString: String(parts.path.dropFirst()))
    }
}

enum PhraseSchedule {
    static let interval: TimeInterval = 3_600

    struct Slot {
        let date: Date
        let number: Int
    }

    static func slotNumber(anchor: Date, now: Date) -> Int {
        max(0, Int(floor(now.timeIntervalSince(anchor) / interval)))
    }

    static func slots(anchor: Date, now: Date, lastObserved: Int) -> [Slot] {
        let first = max(lastObserved, slotNumber(anchor: anchor, now: now))
        return [Slot(date: now, number: first)] + (1...24).map { offset in
            let number = first + offset
            return Slot(
                date: anchor.addingTimeInterval(Double(number) * interval),
                number: number
            )
        }
    }

    static func line(for slot: Int, lines: [TextPair], locale: Locale) -> String? {
        guard !lines.isEmpty else { return nil }
        return lines[slot % lines.count].localized(locale)
    }
}

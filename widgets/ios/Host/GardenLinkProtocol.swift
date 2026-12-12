import Foundation

struct GardenOrigin: Codable {
    let url: URL

    init?(_ url: URL) {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.scheme == "https",
              let host = parts.percentEncodedHost,
              !host.isEmpty, host.count <= 253,
              host.utf8.allSatisfy({ Self.hostCharacters.contains($0) }),
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              parts.percentEncodedPath.isEmpty,
              parts.port.map({ (1...65_535).contains($0) }) ?? true else {
            return nil
        }
        self.url = url
    }

    private static let hostCharacters = Set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-:[]".utf8)

    var endpoint: URL { route("/api/beta/widget") }

    func profileURL(for plantID: UUID) -> URL {
        route("/online/profile/\(plantID.uuidString.lowercased())")
    }

    private func route(_ path: String) -> URL {
        // Construction starts from the validated origin, which has no path, query or fragment.
        var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)!
        parts.path = path
        return parts.url!
    }

    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(URL.self)
        guard let value = Self(raw) else { throw GardenLinkError.invalidResponse }
        self = value
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(url)
    }
}

struct GardenInvite {
    let origin: GardenOrigin
    let code: String

    init?(_ raw: String) {
        guard raw.utf8.count <= 512, raw.utf8.allSatisfy({ (33...126).contains($0) }),
              !raw.contains("\\"),
              var parts = URLComponents(string: raw),
              parts.percentEncodedPath == "/online/garden",
              let fragment = parts.percentEncodedFragment, fragment.hasPrefix("widget=") else { return nil }
        let code = String(fragment.dropFirst("widget=".count))
        guard isCredential(code) else { return nil }
        parts.percentEncodedPath = ""
        parts.fragment = nil
        guard let url = parts.url, let origin = GardenOrigin(url) else { return nil }
        self.origin = origin
        self.code = code
    }
}

func isCredential(_ value: String) -> Bool {
    value.utf8.count == 64 && value.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
}

struct GardenCredential: Codable {
    let origin: GardenOrigin
    let plantID: UUID
    let accessToken: String
}

struct GardenWidgetResponse: Decodable {
    let version: Int
    let plantId: UUID
    let avatar: Plant
    let personality: String
    let accessToken: String?

    func validate(for expectedPlant: UUID? = nil) throws {
        guard version == 1, ["philosopher", "restless", "sleepy", "grumpy", "artist"].contains(personality),
              expectedPlant.map({ $0 == plantId }) ?? true else {
            throw GardenLinkError.invalidResponse
        }
    }

    func credential(for origin: GardenOrigin) throws -> GardenCredential {
        try validate()
        guard let accessToken, isCredential(accessToken) else { throw GardenLinkError.invalidResponse }
        return GardenCredential(origin: origin, plantID: plantId, accessToken: accessToken)
    }
}

enum GardenLinkError: Error, Equatable {
    case rejected
    case unavailable
    case invalidResponse
    case secureStorage
}

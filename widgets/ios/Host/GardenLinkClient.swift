import Foundation
import Security

final class NoWidgetRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

enum GardenLinkClient {
    private struct Command: Encodable {
        let action: String
        var code: String? = nil
    }

    private struct UnlinkResponse: Decodable {
        let ok: Bool
    }

    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 20
        return URLSession(configuration: config, delegate: NoWidgetRedirects(), delegateQueue: nil)
    }()

    static func claim(_ invite: GardenInvite) async throws -> (GardenWidgetResponse, GardenCredential) {
        let response: GardenWidgetResponse = try await send(
            Command(action: "claim", code: invite.code), to: invite.origin
        )
        return (response, try response.credential(for: invite.origin))
    }

    static func refresh(_ credential: GardenCredential) async throws -> GardenWidgetResponse {
        let response: GardenWidgetResponse = try await send(
            Command(action: "refresh"), to: credential.origin, token: credential.accessToken
        )
        try response.validate(for: credential.plantID)
        return response
    }

    static func unlink(_ credential: GardenCredential) async throws {
        let response: UnlinkResponse = try await send(
            Command(action: "unlink"), to: credential.origin, token: credential.accessToken
        )
        guard response.ok else { throw GardenLinkError.invalidResponse }
    }

    private static func send<Response: Decodable>(
        _ command: Command, to origin: GardenOrigin, token: String? = nil
    ) async throws -> Response {
        var request = URLRequest(url: origin.endpoint)
        request.httpMethod = "POST"
        request.httpShouldHandleCookies = false
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token {
            guard isCredential(token) else { throw GardenLinkError.secureStorage }
            request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        }
        request.httpBody = try JSONEncoder().encode(command)
        let (bytes, rawResponse) = try await session.bytes(for: request)
        guard let response = rawResponse as? HTTPURLResponse else { throw GardenLinkError.unavailable }
        if [401, 403, 404, 410].contains(response.statusCode) { throw GardenLinkError.rejected }
        guard (200..<300).contains(response.statusCode) else { throw GardenLinkError.unavailable }
        guard response.expectedContentLength < 16_384 else { throw GardenLinkError.invalidResponse }
        var data = Data()
        for try await byte in bytes {
            guard data.count < 16_384 else { throw GardenLinkError.invalidResponse }
            data.append(byte)
        }
        do {
            return try JSONDecoder().decode(Response.self, from: data)
        } catch {
            throw GardenLinkError.invalidResponse
        }
    }
}

enum GardenKeychain {
    private static func query(_ id: UUID) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "BLOOMVERSE Garden Widget",
            kSecAttrAccount as String: id.uuidString,
            kSecAttrSynchronizable as String: false
        ]
    }

    static func save(_ credential: GardenCredential, for id: UUID) throws {
        var attributes = query(id)
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        attributes[kSecValueData as String] = try JSONEncoder().encode(credential)
        guard SecItemAdd(attributes as CFDictionary, nil) == errSecSuccess else {
            throw GardenLinkError.secureStorage
        }
    }

    static func load(for id: UUID) throws -> GardenCredential? {
        var attributes = query(id)
        attributes[kSecReturnData as String] = true
        attributes[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(attributes as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data,
              let credential = try? JSONDecoder().decode(GardenCredential.self, from: data),
              isCredential(credential.accessToken) else {
            throw GardenLinkError.secureStorage
        }
        return credential
    }

    static func remove(for id: UUID) throws {
        let status = SecItemDelete(query(id) as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw GardenLinkError.secureStorage
        }
    }
}

import Foundation
import XCTest

final class GardenLinkTests: XCTestCase {
    private let code = String(repeating: "a1", count: 32)
    private let plantID = UUID(uuidString: "c71fe66f-447f-47b6-a9a1-f091894f9188")!

    func testInviteSeparatesSecretFromVerifiedOriginAndFixedDestinations() throws {
        let invite = try XCTUnwrap(GardenInvite("https://garden.example:9443/online/garden#widget=\(code)"))
        XCTAssertEqual(invite.origin.url.absoluteString, "https://garden.example:9443")
        XCTAssertEqual(invite.code, code)
        XCTAssertEqual(invite.origin.endpoint.absoluteString, "https://garden.example:9443/api/beta/widget")
        XCTAssertEqual(
            invite.origin.profileURL(for: plantID).absoluteString,
            "https://garden.example:9443/online/profile/c71fe66f-447f-47b6-a9a1-f091894f9188"
        )
    }

    func testRejectsOtherSchemesRoutesQueriesCredentialsAndCredentialsInOtherLocations() {
        let invalid = [
            "http://garden.example/online/garden#widget=\(code)",
            "https://user:password@garden.example/online/garden#widget=\(code)",
            "https://garden.example//online/garden#widget=\(code)",
            "https://garden.example/online/garden/#widget=\(code)",
            "https://garden.example/online/%67arden#widget=\(code)",
            "https://garden.example/online/garden?#widget=\(code)",
            "https://garden.example/online/garden?widget=\(code)",
            "https://garden.example/online/garden#widget=\(code.uppercased())",
            "https://garden.example/online/garden#widget=\(code)&extra=1",
            "https://garden.example/online/garden#%77idget=\(code)",
            "https://garden.example/online/garden#widget=\(code.dropFirst())",
            "https://garden.example:65536/online/garden#widget=\(code)",
            "https:///online/garden#widget=\(code)"
        ]
        for value in invalid {
            XCTAssertNil(GardenInvite(value))
        }
    }

    func testClaimAndRefreshValidateProtocolAndPlantIdentity() throws {
        let invite = try XCTUnwrap(GardenInvite("https://garden.example/online/garden#widget=\(code)"))
        let response = GardenWidgetResponse(version: 1, plantId: plantID, avatar: .monti, personality: "artist", accessToken: code)
        let credential = try response.credential(for: invite.origin)
        XCTAssertEqual(credential.plantID, plantID)
        XCTAssertEqual(credential.accessToken, code)
        XCTAssertNoThrow(try response.validate(for: plantID))
        XCTAssertThrowsError(try response.validate(for: UUID()))
        let bad = GardenWidgetResponse(version: 2, plantId: plantID, avatar: .monti, personality: "artist", accessToken: code)
        XCTAssertThrowsError(try bad.credential(for: invite.origin))
        let missing = GardenWidgetResponse(version: 1, plantId: plantID, avatar: .monti, personality: "artist", accessToken: nil)
        XCTAssertNoThrow(try missing.validate(for: plantID))
        XCTAssertThrowsError(try missing.credential(for: invite.origin))
    }

    func testOfflineProjectionExpiresAtSevenDaysEvenWhenMuted() {
        let now = Date(timeIntervalSince1970: 100_000)
        var profile = WidgetProfile(name: "Garden widget 1", plant: .monti, garden: GardenProjection(verifiedAt: now))
        profile.setPhrases(false, now: now)
        let expiry = now.addingTimeInterval(7 * 24 * 3_600)
        XCTAssertEqual(profile.displayPlant(at: expiry.addingTimeInterval(-1)), .monti)
        XCTAssertNil(profile.displayPlant(at: expiry))
        profile.garden = GardenProjection(verifiedAt: nil)
        XCTAssertNil(profile.displayPlant(at: now))
    }

    func testExistingDemoProfilesDecodeWithoutGardenFields() throws {
        let profile = WidgetProfile(name: "Demo", plant: .bella)
        let data = try JSONEncoder().encode(profile)
        let decoded = try JSONDecoder().decode(WidgetProfile.self, from: data)
        XCTAssertNil(decoded.garden)
        XCTAssertEqual(decoded.displayPlant(at: .distantFuture), .bella)
    }
}

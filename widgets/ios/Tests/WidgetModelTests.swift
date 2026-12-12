import Foundation
import XCTest

final class WidgetModelTests: XCTestCase {
    func testFirstAndCurrentSlotsAndNext24Boundaries() {
        let anchor = Date(timeIntervalSince1970: 123_456)
        XCTAssertEqual(PhraseSchedule.slotNumber(anchor: anchor, now: anchor), 0)
        let now = anchor.addingTimeInterval(9_001)
        let slots = PhraseSchedule.slots(anchor: anchor, now: now, lastObserved: 0)
        XCTAssertEqual(slots.count, 25)
        XCTAssertEqual(slots.first?.date, now)
        XCTAssertEqual(slots.first?.number, 2)
        XCTAssertEqual(slots[1].date, anchor.addingTimeInterval(10_800))
        XCTAssertEqual(slots.last?.number, 26)
        XCTAssertEqual(slots.last?.date, anchor.addingTimeInterval(26 * 3_600))
    }

    func testBackwardClockKeepsPreviouslyObservedSlot() {
        let anchor = Date(timeIntervalSince1970: 100_000)
        let now = anchor.addingTimeInterval(-60)
        let slots = PhraseSchedule.slots(anchor: anchor, now: now, lastObserved: 4)
        XCTAssertEqual(slots.first?.number, 4)
        XCTAssertEqual(slots[1].date, anchor.addingTimeInterval(18_000))
    }

    func testTwoProfilesSwitchAndRestartIndependently() throws {
        var first = WidgetProfile(name: "One", plant: .bella)
        let second = WidgetProfile(name: "Two", plant: .bella)
        let generation = first.generation
        let later = Date(timeIntervalSince1970: 200_000)
        first.setPhrases(false, now: later)
        XCTAssertFalse(first.phrasesEnabled)
        XCTAssertTrue(second.phrasesEnabled)
        XCTAssertNotEqual(first.generation, generation)
        XCTAssertNotEqual(first.id, second.id)

        let data = try JSONEncoder().encode(first)
        first = try JSONDecoder().decode(WidgetProfile.self, from: data)
        XCTAssertFalse(first.phrasesEnabled)

        let quietGeneration = first.generation
        first.setPhrases(true, now: later.addingTimeInterval(60))
        XCTAssertTrue(first.phrasesEnabled)
        XCTAssertNotEqual(first.generation, quietGeneration)
        XCTAssertEqual(first.anchor, later.addingTimeInterval(60))
    }

    func testBilingualCatalogAndDeterministicRotation() throws {
        let bundle = Bundle(for: WidgetModelTests.self)
        let catalog = try XCTUnwrap(Catalog.load(bundle: bundle))
        XCTAssertEqual(catalog.characters.map(\.id), Plant.allCases)
        for character in catalog.characters {
            XCTAssertEqual(character.lines.count, 12)
            XCTAssertEqual(Set(character.lines.map(\.en)).count, 12)
            XCTAssertEqual(Set(character.lines.map(\.ru)).count, 12)
            for (index, phrase) in character.lines.enumerated() {
                XCTAssertFalse(phrase.en.isEmpty)
                XCTAssertFalse(phrase.ru.isEmpty)
                XCTAssertEqual(PhraseSchedule.line(for: index + 12, lines: character.lines, locale: Locale(identifier: "ru")), phrase.ru)
                XCTAssertEqual(PhraseSchedule.line(for: index, lines: character.lines, locale: Locale(identifier: "en")), phrase.en)
            }
        }
        XCTAssertNil(PhraseSchedule.line(for: 0, lines: [], locale: .current))
    }

    func testSettingsURLRoundTripAndRouteValidation() throws {
        let id = UUID()
        XCTAssertEqual(WidgetLink.profileID(from: WidgetLink.url(for: id)), id)
        XCTAssertNil(WidgetLink.profileID(from: WidgetLink.url(for: nil)))
        let unknownRoute = try XCTUnwrap(URL(string: "bloomverse-widget://garden/\(id)"))
        XCTAssertNil(WidgetLink.profileID(from: unknownRoute))
    }
}

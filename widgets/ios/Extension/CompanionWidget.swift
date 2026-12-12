import AppIntents
import SwiftUI
import UIKit
import WidgetKit

struct ProfileEntity: AppEntity {
    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Widget setup")
    static let defaultQuery = ProfileQuery()
    let id: UUID
    let name: String

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)")
    }
}

struct ProfileQuery: EntityQuery {
    func entities(for identifiers: [UUID]) async throws -> [ProfileEntity] {
        let profiles = try ProfileStore.load()
        return identifiers.compactMap { id in
            profiles.first(where: { $0.id == id }).map { ProfileEntity(id: $0.id, name: $0.name) }
        }
    }

    func suggestedEntities() async throws -> [ProfileEntity] {
        try ProfileStore.load().map { ProfileEntity(id: $0.id, name: $0.name) }
    }
}

struct CompanionIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "BLOOMVERSE companion"
    static let description: IntentDescription? = IntentDescription("Create a named setup in BLOOMVERSE, then choose it here.")

    @Parameter(title: "Widget setup")
    var profile: ProfileEntity?
}

struct CompanionEntry: TimelineEntry {
    let date: Date
    let plant: Plant?
    var profileID: UUID? = nil
    var generation: UUID? = nil
    var phrase: String? = nil
}

struct CompanionProvider: AppIntentTimelineProvider {
    private let widgetLocale = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "en")

    func placeholder(in context: Context) -> CompanionEntry {
        CompanionEntry(date: Date(), plant: .fred)
    }

    func snapshot(for configuration: CompanionIntent, in context: Context) async -> CompanionEntry {
        if context.isPreview && configuration.profile == nil {
            return CompanionEntry(
                date: Date(), plant: .fred,
                phrase: Catalog.load()?.character(.fred)?.lines.first?.localized(widgetLocale)
            )
        }
        return makeTimeline(for: configuration, now: Date(), observe: false).entries[0]
    }

    func timeline(for configuration: CompanionIntent, in context: Context) async -> Timeline<CompanionEntry> {
        makeTimeline(for: configuration, now: Date(), observe: true)
    }

    private func makeTimeline(for configuration: CompanionIntent, now: Date, observe: Bool) -> Timeline<CompanionEntry> {
        guard let id = configuration.profile?.id,
              let profile = try? ProfileStore.load().first(where: { $0.id == id }) else {
            return Timeline(entries: [CompanionEntry(date: now, plant: nil)], policy: .never)
        }

        let neutral = CompanionEntry(date: now, plant: nil, profileID: id, generation: profile.generation)
        guard let plant = profile.displayPlant(at: now) else {
            return Timeline(entries: [neutral], policy: .never)
        }
        let quiet = CompanionEntry(date: now, plant: plant, profileID: id, generation: profile.generation)
        let expiry = profile.garden?.expiresAt
        let expiryEntry = expiry.map {
            CompanionEntry(date: $0, plant: nil, profileID: id, generation: profile.generation)
        }
        guard profile.phrasesEnabled,
              let lines = Catalog.load()?.character(plant)?.lines, !lines.isEmpty else {
            return Timeline(entries: [quiet] + [expiryEntry].compactMap { $0 }, policy: .never)
        }

        let schedule = ProfileStore.schedule(for: profile, now: now, record: observe)
        let slots = PhraseSchedule.slots(anchor: schedule.anchor, now: now, lastObserved: schedule.slot)
        var entries = slots.compactMap { slot -> CompanionEntry? in
            if let expiry, slot.date >= expiry { return nil }
            return CompanionEntry(
                date: slot.date, plant: plant, profileID: id, generation: profile.generation,
                phrase: PhraseSchedule.line(for: slot.number, lines: lines, locale: widgetLocale)
            )
        }
        guard let current = try? ProfileStore.load().first(where: { $0.id == id }),
              current.generation == profile.generation,
              current.plant == profile.plant, current.garden?.expiresAt == expiry else {
            // A host edit arrived during generation. Discard the old timeline.
            return Timeline(entries: [neutral], policy: .after(now.addingTimeInterval(60)))
        }
        if let expiryEntry { entries.append(expiryEntry) }
        let refill = slots[23].date
        return Timeline(entries: entries, policy: expiry.map { $0 <= refill } == true ? .never : .after(refill))
    }
}

struct CompanionView: View {
    let entry: CompanionEntry

    @Environment(\.widgetFamily) private var family
    @Environment(\.locale) private var locale

    private var activeProfile: WidgetProfile? {
        guard let id = entry.profileID else { return nil }
        return try? ProfileStore.load().first(where: { $0.id == id })
    }

    var body: some View {
        let profile = activeProfile
        let plant = entry.profileID == nil
            ? entry.plant
            : entry.plant.flatMap { _ in profile?.displayPlant(at: max(Date(), entry.date)) }
        let phrase = entry.profileID == nil || (profile?.phrasesEnabled == true && profile?.generation == entry.generation && plant == entry.plant)
            ? entry.phrase : nil
        Group {
            if let plant {
                if family == .systemMedium, let phrase {
                    HStack(spacing: 8) {
                        portrait(plant).frame(maxWidth: 135)
                        quote(phrase, limit: 3)
                    }
                    .padding(12)
                } else {
                    VStack(spacing: 4) {
                        portrait(plant)
                        if let phrase {
                            quote(phrase, limit: 2)
                        }
                    }
                    .padding(8)
                }
            } else {
                Text("Open BLOOMVERSE to set up a companion.")
                    .font(.headline)
                    .foregroundStyle(.brown)
                    .multilineTextAlignment(.center)
                    .padding()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .containerBackground(for: .widget) {
            ZStack {
                Color(red: 0.96, green: 0.91, blue: 0.81)
                if family == .systemMedium, let plant, let room = image("room_\(plant.rawValue)", "jpg") {
                    GeometryReader { geometry in
                        Image(uiImage: room)
                            .resizable()
                            .scaledToFill()
                            .frame(width: geometry.size.width, height: geometry.size.height)
                            .clipped()
                    }
                }
            }
        }
        .widgetURL(WidgetLink.url(for: profile?.id))
    }

    private func portrait(_ plant: Plant) -> some View {
        let name = Catalog.load()?.character(plant)?.name.localized(locale) ?? plant.rawValue
        return Group {
            if let art = image(plant.rawValue, "png") {
                Image(uiImage: art)
                    .resizable()
                    .scaledToFit()
            } else {
                Image(systemName: "leaf")
                    .font(.largeTitle)
                    .foregroundStyle(.green)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityLabel(Text(verbatim: name))
    }

    private func quote(_ text: String, limit: Int) -> some View {
        Text(verbatim: text)
            .font(.subheadline.weight(.semibold))
            .lineLimit(limit)
            .minimumScaleFactor(0.75)
            .multilineTextAlignment(.center)
            .foregroundStyle(Color(red: 0.20, green: 0.13, blue: 0.08))
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .frame(maxWidth: .infinity)
            .background(Color(red: 1, green: 0.965, blue: 0.88), in: RoundedRectangle(cornerRadius: 10))
    }

    private func image(_ name: String, _ ext: String) -> UIImage? {
        guard let url = Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "art") else { return nil }
        return UIImage(contentsOfFile: url.path)
    }
}

@main
struct BloomverseCompanionWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: ProfileStore.widgetKind, intent: CompanionIntent.self, provider: CompanionProvider()) {
            CompanionView(entry: $0)
        }
        .configurationDisplayName("BLOOMVERSE companion")
        .description("A quiet plant companion for your Home Screen.")
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    }
}

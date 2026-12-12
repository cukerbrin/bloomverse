import SwiftUI
import WidgetKit

@main
struct BloomverseHost: App {
    var body: some Scene {
        WindowGroup { SettingsView() }
    }
}

struct SettingsView: View {
    @Environment(\.locale) private var locale
    @State private var profiles: [WidgetProfile] = []
    @State private var path: [UUID] = []
    @State private var name = ""
    @State private var plant = Plant.fred
    @State private var storageError = false

    private let catalog = Catalog.load()

    var body: some View {
        NavigationStack(path: $path) {
            Form {
                Section {
                    Text("Offline demo with four sample companions.")
                    Text("Add the BLOOMVERSE widget from the Home Screen gallery. Edit the widget and select a named setup. Create a different setup for each widget you want to control separately.")
                }
                if storageError {
                    Text("Widget storage is unavailable. Check the App Group configuration.")
                        .foregroundStyle(.red)
                } else {
                    Section("Widget setups") {
                        ForEach(profiles) { profile in
                            NavigationLink(value: profile.id) {
                                VStack(alignment: .leading) {
                                    Text(verbatim: profile.name)
                                    Text(verbatim: plantName(profile.plant))
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                        .onDelete { offsets in
                            var updated = profiles
                            updated.remove(atOffsets: offsets)
                            persist(updated)
                        }
                    }
                    Section("New setup") {
                        TextField("Name", text: $name)
                        Picker("Companion", selection: $plant) {
                            ForEach(Plant.allCases) { plant in
                                Text(verbatim: plantName(plant)).tag(plant)
                            }
                        }
                        Button("Create setup") { create() }
                            .disabled(trimmedName.isEmpty || profiles.contains(where: {
                                $0.name.localizedCaseInsensitiveCompare(trimmedName) == .orderedSame
                            }))
                    }
                }
            }
            .navigationTitle("BLOOMVERSE")
            .navigationDestination(for: UUID.self) { id in
                if let profile = profiles.first(where: { $0.id == id }) {
                    Form {
                        Text(verbatim: plantName(profile.plant))
                        Toggle("Hourly phrases", isOn: Binding(
                            get: { profiles.first(where: { $0.id == id })?.phrasesEnabled ?? false },
                            set: { enabled in
                                guard let index = profiles.firstIndex(where: { $0.id == id }) else { return }
                                var updated = profiles
                                updated[index].setPhrases(enabled)
                                persist(updated)
                            }
                        ))
                        Text("Text changes inside the widget. No sound or notifications.")
                        if storageError {
                            Text("Widget storage is unavailable. Check the App Group configuration.")
                                .foregroundStyle(.red)
                        }
                    }
                    .navigationTitle(profile.name)
                } else {
                    Text("This setup is no longer available.")
                }
            }
        }
        .onAppear { reload() }
        .onOpenURL { url in
            reload()
            if let id = WidgetLink.profileID(from: url), profiles.contains(where: { $0.id == id }) {
                path = [id]
            } else {
                path = []
            }
        }
    }

    private var trimmedName: String {
        name.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func plantName(_ plant: Plant) -> String {
        catalog?.character(plant)?.name.localized(locale) ?? plant.rawValue
    }

    private func reload() {
        do {
            profiles = try ProfileStore.load()
            storageError = false
        } catch {
            storageError = true
        }
    }

    private func persist(_ updated: [WidgetProfile]) {
        do {
            try ProfileStore.save(updated)
            profiles = updated
            storageError = false
            WidgetCenter.shared.reloadTimelines(ofKind: ProfileStore.widgetKind)
        } catch {
            storageError = true
        }
    }

    private func create() {
        let profile = WidgetProfile(name: trimmedName, plant: plant)
        persist(profiles + [profile])
        if !storageError {
            name = ""
            path = [profile.id]
        }
    }
}

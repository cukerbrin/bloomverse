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
    @Environment(\.openURL) private var openURL
    @State private var profiles: [WidgetProfile] = []
    @State private var path: [UUID] = []
    @State private var name = ""
    @State private var plant = Plant.fred
    @State private var storageError = false
    @State private var linkText = ""
    @State private var pendingInvite: GardenInvite?
    @State private var showConnect = false
    @State private var showForget = false
    @State private var busy = false
    @State private var message: LocalizedStringKey?

    private let catalog = Catalog.load()

    var body: some View {
        NavigationStack(path: $path) {
            Form {
                Text("Add the BLOOMVERSE widget from the Home Screen gallery. Edit the widget and select a named setup. Create a different setup for each widget you want to control separately.")
                if storageError {
                    storageMessage
                } else {
                    Section("Widget setups") {
                        ForEach(profiles) { profile in
                            NavigationLink(value: profile.id) {
                                VStack(alignment: .leading) {
                                    Text(verbatim: profile.name)
                                    if let plant = profile.displayPlant(at: Date()) {
                                        Text(verbatim: plantName(plant)).foregroundStyle(.secondary)
                                    }
                                }
                            }
                            .deleteDisabled(profile.garden != nil)
                        }
                        .onDelete { offsets in
                            var updated = profiles
                            updated.remove(atOffsets: offsets)
                            persist(updated)
                        }
                    }
                    Section("Connect your garden") {
                        SecureField("One-time garden link", text: $linkText)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Button("Review link") { reviewLink() }
                            .disabled(linkText.isEmpty)
                        Text("Create a widget link in your garden and paste it here.")
                        if let message { Text(message) }
                    }
                    .alert("Connect garden?", isPresented: $showConnect, presenting: pendingInvite) { invite in
                        Button("Connect") {
                            pendingInvite = nil
                            linkText = ""
                            perform { await connect(invite) }
                        }
                        Button("Cancel", role: .cancel) { pendingInvite = nil }
                    } message: { invite in
                        Text("Connect to \(invite.origin.url.absoluteString) to show your plant on the Home Screen?")
                    }
                    Section("New demo setup") {
                        TextField("Name", text: $name)
                        Picker("Companion", selection: $plant) {
                            ForEach(Plant.allCases) { plant in
                                Text(verbatim: plantOption(plant)).tag(plant)
                            }
                        }
                        Button("Create setup") { createDemo() }
                            .disabled(trimmedName.isEmpty || hasName(trimmedName))
                    }
                }
            }
            .disabled(busy)
            .navigationTitle("BLOOMVERSE")
            .navigationDestination(for: UUID.self) { id in
                if let profile = profiles.first(where: { $0.id == id }) {
                    settings(for: profile)
                } else {
                    Text("This setup is no longer available.")
                }
            }
        }
        .overlay(alignment: .bottom) {
            if busy {
                ProgressView().padding().background(.regularMaterial, in: Capsule())
            }
        }
        .onAppear { reload() }
        .onOpenURL { url in
            reload()
            guard let id = WidgetLink.profileID(from: url),
                  let profile = profiles.first(where: { $0.id == id }) else {
                path = []
                return
            }
            path = [id]
            if profile.garden != nil, profile.displayPlant(at: Date()) != nil,
               let credential = try? GardenKeychain.load(for: id) {
                openURL(credential.origin.profileURL(for: credential.plantID))
            }
        }
    }

    private func settings(for profile: WidgetProfile) -> some View {
        Form {
            if let plant = profile.displayPlant(at: Date()) {
                Text(verbatim: plantName(plant))
            } else {
                Text("Garden connection needs attention.")
            }

            Toggle("Hourly phrases", isOn: Binding(
                get: { profiles.first(where: { $0.id == profile.id })?.phrasesEnabled ?? false },
                set: { enabled in
                    guard let index = profiles.firstIndex(where: { $0.id == profile.id }) else { return }
                    var updated = profiles
                    updated[index].setPhrases(enabled)
                    persist(updated)
                }
            ))
            Text("Text changes inside the widget. No sound or notifications.")

            if profile.garden != nil {
                Section("Garden connection") {
                    if let credential = try? GardenKeychain.load(for: profile.id) {
                        Text(verbatim: credential.origin.url.absoluteString)
                            .foregroundStyle(.secondary)
                    }
                    if profile.garden?.verifiedAt != nil {
                        Button("Refresh connection") { perform { await refresh(profile.id) } }
                    }
                    Button("Forget garden", role: .destructive) { showForget = true }
                    if let message { Text(message) }
                }
                .confirmationDialog("Forget this garden?", isPresented: $showForget, titleVisibility: .visible) {
                    Button("Forget garden", role: .destructive) { perform { await forget(profile.id) } }
                } message: {
                    Text("The widget will stop showing this plant. Your garden and plant will stay in your account.")
                }
            }

            if storageError { storageMessage }
        }
        .navigationTitle(profile.name)
        .disabled(busy)
    }

    private var storageMessage: some View {
        Text("Widget storage is unavailable. Check the App Group configuration.")
            .foregroundStyle(.red)
    }

    private var trimmedName: String {
        name.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func hasName(_ value: String) -> Bool {
        profiles.contains { $0.name.localizedCaseInsensitiveCompare(value) == .orderedSame }
    }

    private func plantName(_ plant: Plant) -> String {
        catalog?.character(plant)?.name.localized(locale) ?? plant.rawValue
    }

    private func plantOption(_ plant: Plant) -> String {
        guard let character = catalog?.character(plant) else { return plantName(plant) }
        return "\(character.name.localized(locale)) · \(character.species.localized(locale))"
    }

    private func reload() {
        do {
            profiles = try ProfileStore.load()
            storageError = false
        } catch {
            storageError = true
        }
    }

    @discardableResult
    private func persist(_ updated: [WidgetProfile]) -> Bool {
        do {
            try ProfileStore.save(updated)
            profiles = updated
            storageError = false
            WidgetCenter.shared.reloadTimelines(ofKind: ProfileStore.widgetKind)
            return true
        } catch {
            storageError = true
            return false
        }
    }

    private func createDemo() {
        let profile = WidgetProfile(name: trimmedName, plant: plant)
        if persist(profiles + [profile]) {
            name = ""
            path = [profile.id]
        }
    }

    private func reviewLink() {
        message = nil
        guard let invite = GardenInvite(linkText.trimmingCharacters(in: .whitespacesAndNewlines)) else {
            message = "Enter a valid one-time HTTPS garden link."
            return
        }
        pendingInvite = invite
        showConnect = true
    }

    private func perform(_ operation: @escaping @MainActor () async -> Void) {
        guard !busy else { return }
        busy = true
        message = nil
        Task { @MainActor in
            defer { busy = false }
            await operation()
        }
    }

    @MainActor
    private func connect(_ invite: GardenInvite) async {
        do {
            let (projection, credential) = try await GardenLinkClient.claim(invite)
            let base = String(localized: "Garden widget")
            var number = 1
            while hasName("\(base) \(number)") { number += 1 }
            let profile = WidgetProfile(
                name: "\(base) \(number)", plant: projection.avatar,
                garden: GardenProjection(verifiedAt: Date())
            )
            do {
                try GardenKeychain.save(credential, for: profile.id)
            } catch {
                try? await GardenLinkClient.unlink(credential)
                throw error
            }

            guard persist(profiles + [profile]) else {
                try? GardenKeychain.remove(for: profile.id)
                try? await GardenLinkClient.unlink(credential)
                return
            }
            path = [profile.id]
        } catch GardenLinkError.rejected {
            message = "This link is invalid or expired. Create a new link in your garden."
        } catch GardenLinkError.secureStorage {
            message = "The secure connection could not be saved on this device."
        } catch {
            message = "Could not connect to the garden. Check the link and try again."
        }
    }

    @MainActor
    private func refresh(_ id: UUID) async {
        do {
            guard let credential = try GardenKeychain.load(for: id) else { throw GardenLinkError.rejected }
            let projection = try await GardenLinkClient.refresh(credential)
            guard let index = profiles.firstIndex(where: { $0.id == id }) else { return }
            var updated = profiles
            updated[index].plant = projection.avatar
            updated[index].garden = GardenProjection(verifiedAt: Date())
            if persist(updated) { message = "Garden connection refreshed." }
        } catch GardenLinkError.rejected {
            if clearProjection(id) {
                do {
                    try GardenKeychain.remove(for: id)
                    message = "Garden access ended. Create a new link to connect again."
                } catch {
                    message = "The widget is cleared, but the secure connection could not be removed. Try Forget garden again."
                }
            }
        } catch {
            message = "Could not verify the garden. The widget will use its saved image until it expires."
        }
    }

    @MainActor
    private func forget(_ id: UUID) async {
        guard clearProjection(id) else { return }
        do {
            let credential = try GardenKeychain.load(for: id)
            try GardenKeychain.remove(for: id)
            removeLinkedSetup(id)
            if let credential { try await GardenLinkClient.unlink(credential) }
            message = "Garden forgotten."
        } catch GardenLinkError.rejected {
            message = "Garden forgotten."
        } catch GardenLinkError.secureStorage {
            message = "The widget is cleared, but the secure connection could not be removed. Try Forget garden again."
        } catch {
            message = "Garden forgotten on this device. Use your garden to revoke remote access."
        }
    }

    private func removeLinkedSetup(_ id: UUID) {
        if persist(profiles.filter { $0.id != id }) { path = [] }
    }

    private func clearProjection(_ id: UUID) -> Bool {
        guard let index = profiles.firstIndex(where: { $0.id == id }) else { return false }
        var updated = profiles
        updated[index].plant = nil
        updated[index].garden = GardenProjection(verifiedAt: nil)
        updated[index].generation = UUID()
        return persist(updated)
    }
}

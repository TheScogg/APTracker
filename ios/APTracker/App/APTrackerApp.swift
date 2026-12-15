import SwiftUI

@main
struct APTrackerApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .preferredColorScheme(.dark)
                .tint(Theme.accent)
                .task { await model.start() }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .active:
                if model.phase == .ready {
                    Task { await model.refresh() }
                    model.startPolling()
                }
            case .background:
                model.stopPolling()
            default:
                break
            }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Group {
            switch model.phase {
            case .launching:
                ProgressView("Loading AP Tracker…")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Theme.background)
            case .signedOut:
                SignInView()
            case .choosingPlant:
                PlantPickerView()
            case .ready:
                FloorView()
            }
        }
        .animation(.default, value: model.phase)
    }
}

import SwiftUI

struct SignInView: View {
    @Environment(AppModel.self) private var model
    @State private var showSettings = false

    var body: some View {
        VStack(spacing: 28) {
            Spacer()
            AppLogo(size: 88)
            VStack(spacing: 6) {
                (Text("AP-").foregroundStyle(Theme.text) + Text("TRACKER").foregroundStyle(Theme.accent))
                    .font(.system(.largeTitle, design: .rounded).weight(.heavy))
                Text("Floor issues, from your pocket.")
                    .foregroundStyle(Theme.textMuted)
            }

            if let error = model.signInError {
                Text(error)
                    .font(.callout)
                    .foregroundStyle(Theme.red)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal)
            }

            VStack(spacing: 12) {
                if model.canRetryLaunch {
                    Button {
                        Task { await model.retryLaunch() }
                    } label: {
                        Label("Try again", systemImage: "arrow.clockwise")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                }

                Button {
                    Task { await model.signIn() }
                } label: {
                    HStack {
                        if model.isSigningIn { ProgressView().tint(.white) }
                        Text(model.isSigningIn ? "Signing in…" : "Sign in with Google")
                            .fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(model.canRetryLaunch ? Theme.surfaceRaised : Theme.accent)
                .controlSize(.large)
                .disabled(model.isSigningIn)

                if !AppConfig.isGoogleSignInConfigured {
                    Text("Google sign-in isn't configured in this build yet. See docs/ios-app.md.")
                        .font(.footnote)
                        .foregroundStyle(Theme.textMuted)
                        .multilineTextAlignment(.center)
                }
            }
            .padding(.horizontal, 32)
            .frame(maxWidth: 440)

            Spacer()

            Button {
                showSettings = true
            } label: {
                Label(AppConfig.apiBaseURL.host ?? "Server", systemImage: "server.rack")
                    .font(.footnote)
            }
            .foregroundStyle(Theme.textMuted)
            .padding(.bottom)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.background)
        .sheet(isPresented: $showSettings) {
            NavigationStack { ServerSettingsForm() }
        }
    }
}

/// The orange gear square from the web header.
struct AppLogo: View {
    var size: CGFloat = 32

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.22)
            .fill(Theme.accent)
            .frame(width: size, height: size)
            .overlay(
                Image(systemName: "gearshape.fill")
                    .font(.system(size: size * 0.5, weight: .bold))
                    .foregroundStyle(.white)
            )
            .accessibilityHidden(true)
    }
}

struct PlantPickerView: View {
    @Environment(AppModel.self) private var model
    @State private var opening: String?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(model.plants) { plant in
                        Button {
                            opening = plant.plantId
                            Task {
                                await model.open(plant: plant)
                                opening = nil
                            }
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(plant.displayName).font(.headline).foregroundStyle(Theme.text)
                                    if let role = plant.role, !role.isEmpty {
                                        Text(role.capitalized).font(.caption).foregroundStyle(Theme.textMuted)
                                    }
                                }
                                Spacer()
                                if opening == plant.plantId {
                                    ProgressView()
                                } else if plant.plantId == model.membership?.plantId {
                                    Image(systemName: "checkmark").foregroundStyle(Theme.accent)
                                }
                            }
                        }
                        .disabled(opening != nil)
                    }
                } footer: {
                    if let banner = model.banner {
                        Text(banner).foregroundStyle(Theme.red)
                    }
                }
            }
            .navigationTitle("Choose a plant")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        if model.membership != nil {
                            Button("Back to floor") {
                                if let current = model.membership {
                                    Task { await model.open(plant: current) }
                                }
                            }
                        }
                        Button("Sign out", role: .destructive) {
                            Task { await model.signOut() }
                        }
                    } label: {
                        Image(systemName: "person.crop.circle")
                    }
                }
            }
        }
    }
}

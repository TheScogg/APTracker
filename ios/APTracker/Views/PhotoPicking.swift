import PhotosUI
import SwiftUI
import UIKit

/// Camera + library buttons and thumbnails of the photos waiting to upload.
struct PhotoPickerSection: View {
    @Binding var photos: [PendingPhoto]
    var limit = 5

    @State private var libraryItems: [PhotosPickerItem] = []
    @State private var showCamera = false

    var body: some View {
        Section {
            if !photos.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(photos) { photo in
                            Image(uiImage: photo.image)
                                .resizable()
                                .scaledToFill()
                                .frame(width: 84, height: 84)
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                                .overlay(alignment: .topTrailing) {
                                    Button {
                                        photos.removeAll { $0.id == photo.id }
                                    } label: {
                                        Image(systemName: "xmark.circle.fill")
                                            .symbolRenderingMode(.palette)
                                            .foregroundStyle(.white, .black.opacity(0.6))
                                    }
                                    .padding(4)
                                    .accessibilityLabel("Remove photo")
                                }
                        }
                    }
                    .padding(.vertical, 4)
                }
            }
            HStack {
                if UIImagePickerController.isSourceTypeAvailable(.camera) {
                    Button {
                        showCamera = true
                    } label: {
                        Label("Take photo", systemImage: "camera.fill")
                    }
                    .disabled(photos.count >= limit)
                    Spacer()
                }
                PhotosPicker(selection: $libraryItems, maxSelectionCount: max(1, limit - photos.count), matching: .images) {
                    Label("Choose photos", systemImage: "photo.on.rectangle")
                }
                .disabled(photos.count >= limit)
            }
            .buttonStyle(.borderless)
        } header: {
            Text("Photos")
        } footer: {
            Text("Up to \(limit). Photos are resized before upload.")
        }
        .fullScreenCover(isPresented: $showCamera) {
            CameraPicker { image in
                if let image, photos.count < limit {
                    photos.append(PendingPhoto(image: image, takenAt: Date()))
                }
            }
            .ignoresSafeArea()
        }
        .onChange(of: libraryItems) { _, items in
            guard !items.isEmpty else { return }
            Task {
                for item in items where photos.count < limit {
                    if let data = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: data) {
                        photos.append(PendingPhoto(image: image, takenAt: Date()))
                    }
                }
                libraryItems = []
            }
        }
    }
}

/// UIKit camera, since SwiftUI has no camera view of its own.
struct CameraPicker: UIViewControllerRepresentable {
    let onFinish: (UIImage?) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker
        init(_ parent: CameraPicker) { self.parent = parent }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            parent.onFinish(info[.originalImage] as? UIImage)
            parent.dismiss()
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.onFinish(nil)
            parent.dismiss()
        }
    }
}

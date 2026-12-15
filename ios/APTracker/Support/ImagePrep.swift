import UIKit

/// Photos go up as JPEG data URLs, so shrink them first (floor Wi-Fi can be slow).
enum ImagePrep {
    static func jpeg(from image: UIImage, maxDimension: CGFloat = 1600, quality: CGFloat = 0.72) -> Data? {
        let size = image.size
        let longest = max(size.width, size.height)
        let scale = longest > maxDimension ? maxDimension / longest : 1
        let target = CGSize(width: (size.width * scale).rounded(), height: (size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        let resized = UIGraphicsImageRenderer(size: target, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: target))
        }
        return resized.jpegData(compressionQuality: quality)
    }
}

/// A photo picked or taken on the phone, waiting to be uploaded.
struct PendingPhoto: Identifiable {
    let id = UUID()
    let image: UIImage
    let takenAt: Date
}

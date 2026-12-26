import ExpoModulesCore
import Photos
import UIKit

public class KlypPhotoThumbnailsModule: Module {
  private let imageManager = PHCachingImageManager()

  public func definition() -> ModuleDefinition {
    Name("KlypPhotoThumbnails")

    AsyncFunction("getThumbnail") { (assetId: String, width: Double, height: Double, promise: Promise) in
      self.loadFastThumbnail(assetId: assetId, width: width, height: height, promise: promise)
    }

    AsyncFunction("getDisplay") { (assetId: String, width: Double, height: Double, promise: Promise) in
      self.loadDisplayImage(assetId: assetId, width: width, height: height, promise: promise)
    }

    AsyncFunction("getOriginal") { (assetId: String, width: Double, height: Double, promise: Promise) in
      self.loadOriginal(assetId: assetId, width: width, height: height, promise: promise)
    }

    AsyncFunction("prefetch") { (assetIds: [String], width: Double, height: Double) in
      self.prefetch(assetIds: assetIds, width: width, height: height)
    }
  }

  private func localIdentifier(from assetId: String) -> String {
    var cleanId = assetId.removingPercentEncoding ?? assetId
    if cleanId.hasPrefix("ph://") {
      cleanId = String(cleanId.dropFirst(5))
    }
    if cleanId.hasPrefix("/") {
      cleanId = String(cleanId.dropFirst())
    }
    return cleanId
  }

  private func displaySize(width: Double, height: Double) -> CGSize {
    let screen = UIScreen.main.bounds.size
    let scale = UIScreen.main.scale
    let pixelWidth = max(width, Double(screen.width * scale))
    let pixelHeight = max(height, Double(screen.height * scale))
    return CGSize(width: pixelWidth, height: pixelHeight)
  }

  private func asset(for assetId: String) -> PHAsset? {
    let cleanId = localIdentifier(from: assetId)
    return PHAsset.fetchAssets(withLocalIdentifiers: [cleanId], options: nil).firstObject
  }

  private func loadFastThumbnail(
    assetId: String,
    width: Double,
    height: Double,
    promise: Promise
  ) {
    guard let asset = asset(for: assetId) else {
      promise.resolve(nil)
      return
    }

    let cleanId = localIdentifier(from: assetId)
    let targetSize = displaySize(width: width, height: height)
    let displayCache = cacheURL(assetId: cleanId, kind: "gallery2", size: targetSize)
    if FileManager.default.fileExists(atPath: displayCache.path) {
      promise.resolve(displayCache.absoluteString)
      return
    }

    let cacheURL = cacheURL(assetId: cleanId, kind: "fast5", size: targetSize)
    if FileManager.default.fileExists(atPath: cacheURL.path) {
      promise.resolve(cacheURL.absoluteString)
      return
    }

    requestImage(
      asset: asset,
      targetSize: targetSize,
      deliveryMode: .opportunistic,
      resizeMode: .fast,
      allowNetwork: false,
      acceptDegraded: false,
      timeout: 0.35
    ) { image in
      let cache = image.flatMap { self.isGalleryQuality($0) ? cacheURL : nil }
      self.writeAndResolve(image: image, cacheURL: cache, quality: 0.86, promise: promise)
    }
  }

  private func loadDisplayImage(
    assetId: String,
    width: Double,
    height: Double,
    promise: Promise
  ) {
    guard let asset = asset(for: assetId) else {
      promise.resolve(nil)
      return
    }

    let cleanId = localIdentifier(from: assetId)
    let targetSize = displaySize(width: width, height: height)
    let cacheURL = cacheURL(assetId: cleanId, kind: "gallery2", size: targetSize)
    if FileManager.default.fileExists(atPath: cacheURL.path) {
      promise.resolve(cacheURL.absoluteString)
      return
    }

    // La version de l'iPhone d'abord. opportunistic garde la meilleure image reçue, même « dégradée ».
    requestImage(
      asset: asset,
      targetSize: targetSize,
      deliveryMode: .opportunistic,
      resizeMode: .fast,
      allowNetwork: false,
      acceptDegraded: false,
      timeout: 1.2
    ) { localImage in
      if let localImage, self.isGalleryQuality(localImage) {
        self.writeAndResolve(image: localImage, cacheURL: cacheURL, quality: 0.93, promise: promise)
        return
      }

      // Miniature trop petite : demander à iCloud une version à la taille de l'écran, pas l'original.
      self.requestImage(
        asset: asset,
        targetSize: targetSize,
        deliveryMode: .opportunistic,
        resizeMode: .fast,
        allowNetwork: true,
        acceptDegraded: false,
        timeout: 8
      ) { cloudImage in
        let cache = cloudImage.flatMap { self.isGalleryQuality($0) ? cacheURL : nil }
        self.writeAndResolve(image: cloudImage ?? localImage, cacheURL: cache, quality: 0.93, promise: promise)
      }
    }
  }

  private func prefetch(assetIds: [String], width: Double, height: Double) {
    let identifiers = assetIds.map { localIdentifier(from: $0) }
    let assets = PHAsset.fetchAssets(withLocalIdentifiers: identifiers, options: nil)
    var collected: [PHAsset] = []
    assets.enumerateObjects { asset, _, _ in
      collected.append(asset)
    }
    guard !collected.isEmpty else { return }

    let localOptions = PHImageRequestOptions()
    localOptions.deliveryMode = .highQualityFormat
    localOptions.resizeMode = .fast
    localOptions.isNetworkAccessAllowed = false
    localOptions.isSynchronous = false

    let targetSize = displaySize(width: width, height: height)
    imageManager.startCachingImages(
      for: collected,
      targetSize: targetSize,
      contentMode: .aspectFit,
      options: localOptions
    )
  }

  private func isGalleryQuality(_ image: UIImage) -> Bool {
    let pixelWidth = image.size.width * image.scale
    let pixelHeight = image.size.height * image.scale
    return max(pixelWidth, pixelHeight) >= 900
  }

  private func loadOriginal(
    assetId: String,
    width: Double,
    height: Double,
    promise: Promise
  ) {
    guard let asset = asset(for: assetId) else {
      promise.resolve(nil)
      return
    }

    let cleanId = localIdentifier(from: assetId)
    if let cached = existingOriginalURL(assetId: cleanId) {
      promise.resolve(cached.absoluteString)
      return
    }

    let options = PHImageRequestOptions()
    options.isNetworkAccessAllowed = true
    options.deliveryMode = .highQualityFormat
    options.version = .current
    options.isSynchronous = false

    imageManager.requestImageDataAndOrientation(for: asset, options: options) { data, uti, _, info in
      if let cancelled = info?[PHImageCancelledKey] as? Bool, cancelled {
        promise.resolve(nil)
        return
      }

      if let data, !data.isEmpty {
        let fileURL = self.originalCacheURL(assetId: cleanId, ext: self.fileExtension(for: uti))
        do {
          try FileManager.default.createDirectory(
            at: fileURL.deletingLastPathComponent(),
            withIntermediateDirectories: true
          )
          try data.write(to: fileURL, options: .atomic)
          promise.resolve(fileURL.absoluteString)
          return
        } catch {
          // Fall through to the maximum-size image request.
        }
      }

      let reason = (info?[PHImageErrorKey] as? NSError)
        .map { "\($0.domain) \($0.code) : \($0.localizedDescription)" }

      self.requestImage(
        asset: asset,
        targetSize: PHImageManagerMaximumSize,
        deliveryMode: .highQualityFormat,
        resizeMode: .none,
        allowNetwork: true,
        acceptDegraded: false,
        timeout: 20
      ) { image in
        guard let image else {
          promise.reject("ERR_ORIGINAL", reason ?? "iCloud n'a pas envoyé l'image en 20 s")
          return
        }
        let fileURL = self.originalCacheURL(assetId: cleanId, ext: "jpg")
        self.writeAndResolve(image: image, cacheURL: fileURL, quality: 0.95, promise: promise)
      }
    }
  }

  private func fileExtension(for uti: String?) -> String {
    let value = (uti ?? "").lowercased()
    if value.contains("png") { return "png" }
    if value.contains("heic") || value.contains("heif") { return "heic" }
    return "jpg"
  }

  private func originalCacheURL(assetId: String, ext: String) -> URL {
    let safeId = assetId
      .components(separatedBy: CharacterSet.alphanumerics.inverted)
      .joined(separator: "_")
    let directory = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("KlypThumbnails", isDirectory: true)
    return directory.appendingPathComponent("\(safeId)_hd4_full.\(ext)")
  }

  private func existingOriginalURL(assetId: String) -> URL? {
    for ext in ["jpg", "jpeg", "heic", "png"] {
      let url = originalCacheURL(assetId: assetId, ext: ext)
      if FileManager.default.fileExists(atPath: url.path) {
        return url
      }
    }
    return nil
  }

  private func requestImage(
    asset: PHAsset,
    targetSize: CGSize,
    deliveryMode: PHImageRequestOptionsDeliveryMode,
    resizeMode: PHImageRequestOptionsResizeMode,
    allowNetwork: Bool,
    acceptDegraded: Bool,
    timeout: TimeInterval,
    completion: @escaping (UIImage?) -> Void
  ) {
    let options = PHImageRequestOptions()
    options.deliveryMode = deliveryMode
    options.resizeMode = resizeMode
    options.version = .current
    options.isNetworkAccessAllowed = allowNetwork
    options.isSynchronous = false

    let lock = NSLock()
    var didFinish = false
    var bestImage: UIImage?

    let finish: (UIImage?) -> Void = { image in
      lock.lock()
      defer { lock.unlock() }
      guard !didFinish else { return }
      didFinish = true
      completion(image)
    }

    imageManager.requestImage(
      for: asset,
      targetSize: targetSize,
      contentMode: .aspectFit,
      options: options
    ) { image, info in
      // Garder l'image avant de tester l'erreur : iCloud peut envoyer les deux ensemble.
      lock.lock()
      if let image { bestImage = image }
      let current = bestImage
      lock.unlock()

      let cancelled = info?[PHImageCancelledKey] as? Bool ?? false
      let failed = info?[PHImageErrorKey] != nil
      let isDegraded = info?[PHImageResultIsDegradedKey] as? Bool ?? false
      if cancelled || failed || !isDegraded || (acceptDegraded && image != nil) {
        finish(current)
      }
    }

    DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + timeout) {
      lock.lock()
      let current = bestImage
      lock.unlock()
      finish(current)
    }
  }

  private func jpegData(from image: UIImage, quality: CGFloat) -> Data? {
    if let data = image.jpegData(compressionQuality: quality) {
      return data
    }

    let format = UIGraphicsImageRendererFormat.default()
    format.scale = max(image.scale, 1)
    format.opaque = true
    let renderer = UIGraphicsImageRenderer(size: image.size, format: format)
    let rendered = renderer.image { _ in
      image.draw(in: CGRect(origin: .zero, size: image.size))
    }
    return rendered.jpegData(compressionQuality: quality)
  }

  private func writeAndResolve(image: UIImage?, cacheURL: URL?, quality: CGFloat, promise: Promise) {
    guard let image else {
      promise.resolve(nil)
      return
    }

    DispatchQueue.global(qos: .userInitiated).async {
      guard let data = self.jpegData(from: image, quality: quality) else {
        promise.resolve(nil)
        return
      }

      let fileURL = cacheURL ?? FileManager.default.temporaryDirectory
        .appendingPathComponent("klyp-\(UUID().uuidString).jpg")

      do {
        try FileManager.default.createDirectory(
          at: fileURL.deletingLastPathComponent(),
          withIntermediateDirectories: true
        )
        try data.write(to: fileURL, options: .atomic)
        promise.resolve(fileURL.absoluteString)
      } catch {
        promise.resolve(nil)
      }
    }
  }

  private func cacheURL(assetId: String, kind: String, size: CGSize) -> URL {
    let safeId = assetId
      .components(separatedBy: CharacterSet.alphanumerics.inverted)
      .joined(separator: "_")
    let filename = "\(safeId)_\(kind)_\(Int(size.width))x\(Int(size.height)).jpg"
    let directory = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("KlypThumbnails", isDirectory: true)
    return directory.appendingPathComponent(filename)
  }
}

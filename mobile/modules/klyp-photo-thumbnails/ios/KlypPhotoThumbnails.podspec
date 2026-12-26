Pod::Spec.new do |s|
  s.name           = 'KlypPhotoThumbnails'
  s.version        = '1.0.0'
  s.summary        = 'Local PhotoKit previews for Klyp'
  s.description    = 'Loads gallery-quality photo previews without waiting for the iCloud original.'
  s.author         = 'Klyp'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Photos', 'UIKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }

  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'
end

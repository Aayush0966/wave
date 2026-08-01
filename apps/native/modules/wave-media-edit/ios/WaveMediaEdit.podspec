Pod::Spec.new do |s|
  s.name = 'WaveMediaEdit'
  s.version = '1.0.0'
  s.summary = 'Wave camera media editing'
  s.description = 'Renders photo stickers and exports silent camera video.'
  s.license = { :type => 'MIT' }
  s.author = 'Wave'
  s.homepage = 'https://github.com/Aayush0966/wave'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => 'https://github.com/Aayush0966/wave.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'UIKit', 'Vision', 'CoreImage', 'ImageIO'
  s.source_files = '**/*.swift'
end

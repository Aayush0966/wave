Pod::Spec.new do |s|
  s.name = 'WaveCallAudio'
  s.version = '1.0.0'
  s.summary = 'Wave call audio routing'
  s.description = 'Selects the audio device used during a Wave call.'
  s.license = { :type => 'MIT' }
  s.author = 'Wave'
  s.homepage = 'https://github.com/Aayush0966/wave'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => 'https://github.com/Aayush0966/wave.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation'
  s.source_files = '**/*.swift'
end

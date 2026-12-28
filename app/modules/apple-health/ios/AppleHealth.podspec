Pod::Spec.new do |s|
  s.name           = 'AppleHealth'
  s.version        = '1.0.0'
  s.summary        = 'Reads sleep, HRV and resting heart rate from Apple Health'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'Watts Next'
  s.homepage       = 'https://watts-next.cc'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/naidze/watts-next.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'HealthKit'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end

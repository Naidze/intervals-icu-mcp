// Sleep, HRV and resting heart rate from Apple Health, as they are kept there; lib/nights.ts makes nights of them.
// It only reads: nothing is ever written to Apple Health.
import ExpoModulesCore
import HealthKit

public final class AppleHealthModule: Module {
  private let store = HKHealthStore()
  private let sleep = HKCategoryType(.sleepAnalysis)
  private let hrv = HKQuantityType(.heartRateVariabilitySDNN)
  private let resting = HKQuantityType(.restingHeartRate)

  public func definition() -> ModuleDefinition {
    Name("AppleHealth")

    // False on an iPad without the Health app.
    Function("available") { () -> Bool in
      return HKHealthStore.isHealthDataAvailable()
    }

    // Apple's own page, the first time. It never says what the rider turned off there.
    AsyncFunction("ask") { () async throws -> Void in
      try await self.store.requestAuthorization(toShare: [], read: [self.sleep, self.hrv, self.resting])
    }

    // Everything since then: [source, start, end, value] with times in ms. Sleep's value is Apple's number for the stage.
    AsyncFunction("read") { (since: Double) async throws -> [String: [[Any]]] in
      let from = Date(timeIntervalSince1970: since / 1000)
      let asleep = try await self.samples(self.sleep, from).compactMap { ($0 as? HKCategorySample).map { row($0, Double($0.value)) } }
      let hrv = try await self.samples(self.hrv, from).compactMap { ($0 as? HKQuantitySample).map { row($0, $0.quantity.doubleValue(for: .secondUnit(with: .milli))) } }
      let resting = try await self.samples(self.resting, from).compactMap { ($0 as? HKQuantitySample).map { row($0, $0.quantity.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))) } }
      return ["sleep": asleep, "hrv": hrv, "resting": resting]
    }
  }

  private func samples(_ type: HKSampleType, _ from: Date) async throws -> [HKSample] {
    return try await withCheckedThrowingContinuation { done in
      let order = [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]
      store.execute(HKSampleQuery(sampleType: type, predicate: HKQuery.predicateForSamples(withStart: from, end: nil), limit: HKObjectQueryNoLimit, sortDescriptors: order) { _, found, error in
        if let error = error {
          done.resume(throwing: error)
        } else {
          done.resume(returning: found ?? [])
        }
      })
    }
  }
}

private func row(_ sample: HKSample, _ value: Double) -> [Any] {
  return [sample.sourceRevision.source.bundleIdentifier, sample.startDate.timeIntervalSince1970 * 1000, sample.endDate.timeIntervalSince1970 * 1000, value]
}

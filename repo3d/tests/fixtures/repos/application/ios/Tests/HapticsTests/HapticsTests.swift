import XCTest
@testable import Haptics

final class HapticsTests: XCTestCase {
    func testShared() { XCTAssertNotNil(Haptics.shared) }
}

import XCTest
@testable import LokipsiOS

/// The test runner is unsigned (no keychain entitlement), so it reproduces the
/// exact condition of the dev simulator app: Keychain denied. This verifies the
/// JWT still round-trips via the UserDefaults fallback (the fix for "created an
/// account but can't log in").
final class TokenStoreTests: XCTestCase {
    func test_tokenPersistsWhenKeychainUnavailable() async {
        let store = TokenStore()
        await store.delete()

        await store.write("jwt-abc-123")
        let read = await store.read()
        XCTAssertEqual(read, "jwt-abc-123", "token must persist even when the Keychain is denied (-34018)")

        await store.delete()
        let afterDelete = await store.read()
        XCTAssertNil(afterDelete, "delete() must clear the token")
    }
}

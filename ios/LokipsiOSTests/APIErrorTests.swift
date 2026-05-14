import XCTest
@testable import LokipsiOS

/// APIError + APIErrorEnvelope round-trip tests. The Fastify error envelope
/// is `{ error, message, statusCode, details?, requestId }` — these tests
/// pin that shape so a backend regression that changes the envelope shows
/// up immediately in CI rather than in production.
final class APIErrorTests: XCTestCase {
    private let decoder = JSONDecoder()

    func test_validationEnvelopeDecodes() throws {
        let json = """
        {
          "error": "BadRequest",
          "message": "Validation failed",
          "statusCode": 400,
          "details": [
            { "path": "name", "message": "Name is required" },
            { "path": "email", "message": "Bad email format" }
          ],
          "requestId": "req_abc"
        }
        """
        let env = try decoder.decode(APIErrorEnvelope.self, from: Data(json.utf8))
        XCTAssertEqual(env.statusCode, 400)
        XCTAssertEqual(env.details?.count, 2)
        XCTAssertEqual(env.details?[0].path, "name")
    }

    func test_unauthorizedErrorLocalizedDescription() {
        let err = APIError.unauthorized
        XCTAssertNotNil(err.errorDescription)
        XCTAssertTrue(err.errorDescription!.lowercased().contains("session"))
    }

    func test_validationErrorSurfacesFirstFieldMessage() {
        let err = APIError.validation([
            FieldError(path: "email", message: "Invalid email")
        ])
        XCTAssertEqual(err.errorDescription, "Invalid email")
    }

    func test_emptyValidationFallbackText() {
        let err = APIError.validation([])
        XCTAssertEqual(err.errorDescription, "Validation failed.")
    }

    func test_serverErrorReturnsMessage() {
        let err = APIError.server(statusCode: 500, message: "Internal", requestId: nil)
        XCTAssertEqual(err.errorDescription, "Internal")
    }
}

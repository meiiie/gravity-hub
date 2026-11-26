import XCTest
@testable import GravityHubCore

final class GravityHubCoreTests: XCTestCase {
    func testParsesHttpsQuickTunnelWithHashToken() throws {
        let tok = String(repeating: "a", count: 64)
        let res = PairLinkParser.parse("https://sample-hub.trycloudflare.com/#token=\(tok)")
        let parsed = try res.get()
        XCTAssertEqual(parsed.originString, "https://sample-hub.trycloudflare.com")
        XCTAssertEqual(parsed.token, tok)
        XCTAssertEqual(parsed.hostLabel, "sample-hub.trycloudflare.com")
    }

    func testParsesLanOriginWithQueryTokenAndPort() throws {
        let tok = "0123456789abcdef0123456789abcdef"
        let res = PairLinkParser.parse("http://192.168.1.98:7420/?token=\(tok)")
        let parsed = try res.get()
        XCTAssertEqual(parsed.originString, "http://192.168.1.98:7420")
        XCTAssertEqual(parsed.token, tok)
        XCTAssertEqual(parsed.hostLabel, "192.168.1.98:7420")
    }

    func testAutoAddsSchemeForBareLanAndDomainInputs() throws {
        let lan = try PairLinkParser.parse("192.168.1.98:7420").get()
        XCTAssertEqual(lan.originString, "http://192.168.1.98:7420")
        XCTAssertNil(lan.token)

        let domain = try PairLinkParser.parse("hub.example.com").get()
        XCTAssertEqual(domain.originString, "https://hub.example.com")
    }

    func testRejectsLoopbackAddressesForPhonePairing() {
        XCTAssertEqual(
            PairLinkParser.parse("http://127.0.0.1:7420/#token=abcdef0123456789"),
            .failure(.loopbackAddress)
        )
        XCTAssertEqual(
            PairLinkParser.parse("http://localhost:7420"),
            .failure(.loopbackAddress)
        )
    }

    func testHostProfileUpsertDeduplicatesAndMovesActiveToFront() throws {
        let p1 = try PairLinkParser.parse("http://192.168.1.98:7420").get()
        let p2 = try PairLinkParser.parse("https://abc.trycloudflare.com").get()
        let t1 = Date(timeIntervalSince1970: 1000)
        let t2 = Date(timeIntervalSince1970: 2000)
        let t3 = Date(timeIntervalSince1970: 3000)

        let (l1, h1) = HostProfileList.upsert([], parsed: p1, now: t1)
        let (l2, _) = HostProfileList.upsert(l1, parsed: p2, now: t2)
        let (l3, h1Again) = HostProfileList.upsert(l2, parsed: p1, now: t3)

        XCTAssertEqual(l3.count, 2)
        XCTAssertEqual(l3[0].id, h1.id)
        XCTAssertEqual(h1Again.id, h1.id)
        XCTAssertEqual(l3[0].lastConnectedAt, t3)
        XCTAssertTrue(l3[1].isHTTPS)
    }
}

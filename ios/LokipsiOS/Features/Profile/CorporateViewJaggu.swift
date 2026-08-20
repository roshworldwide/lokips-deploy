import SwiftUI
import CoreImage
import CoreImage.CIFilterBuiltins

/// **Jaggu AI** — the ask-about-this-professional panel from the Corporate View
/// web page (avatar + title, prompt bar, suggested-question chips, answer).
///
/// It posts to the SAME deployed function the web app uses,
/// `https://corporateview.lokips.com/api/jaggu-ai`, with the same
/// `{profileData, question}` body — so no new Lokips backend endpoint is
/// needed and answers stay identical across web and iOS. If that host is
/// unreachable the panel says so and the rest of the profile is unaffected,
/// matching the web's own failure copy.
struct CVJagguPanel: View {
    let profile: CVProfile

    @State private var input = ""
    @State private var activeQuestion: String?
    @State private var answer: String?
    @State private var isAsking = false
    @State private var errorText: String?
    @FocusState private var focused: Bool

    private static let suggestions = [
        "What are this professional's strongest technical skills?",
        "How would this person contribute to an AI-focused team?",
        "What industries align best with this professional's experience?",
        "What type of role would this person excel in?",
    ]

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                jagguMark(32)
                Text("Jaggu AI")
                    .font(.system(size: 16, weight: .bold))
                    .foregroundStyle(CV.ink)
            }
            .padding(.bottom, 16)

            Text("Ask Jaggu AI about this professional's strengths, experience, and background")
                .font(.system(size: 12))
                .foregroundStyle(CV.subtle)
                .multilineTextAlignment(.center)
                .lineSpacing(3)
                .padding(.bottom, 20)

            // Prompt bar
            HStack(spacing: 10) {
                jagguMark(26)
                if let q = activeQuestion {
                    Text(q)
                        .font(.system(size: 13))
                        .foregroundStyle(CV.ink)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    Button {
                        activeQuestion = nil; answer = nil; errorText = nil
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(CV.subtle)
                            .frame(width: 22, height: 22)
                            .background(Color(hex: 0xF5F5F5))
                            .clipShape(Circle())
                            .overlay(Circle().stroke(CV.divider, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                } else {
                    TextField("Ask about this professional…", text: $input)
                        .font(.system(size: 13))
                        .foregroundStyle(CV.ink)
                        .focused($focused)
                        .submitLabel(.send)
                        .onSubmit { ask(input.trimmingCharacters(in: .whitespaces)) }
                }
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(minHeight: 44)
            .background(CV.card)
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(CV.cardBorder, lineWidth: 1))

            if isAsking {
                HStack(spacing: 8) {
                    ProgressView().scaleEffect(0.7)
                    Text("Jaggu is reading the profile…")
                        .font(.system(size: 12))
                        .foregroundStyle(CV.subtle)
                }
                .padding(.top, 14)
            } else if let answer {
                Text(answer)
                    .font(.system(size: 13))
                    .foregroundStyle(CV.body)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(14)
                    .background(CV.card)
                    .clipShape(RoundedRectangle(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(CV.cardBorder, lineWidth: 1))
                    .padding(.top, 12)
            } else if let errorText {
                Text(errorText)
                    .font(.system(size: 12))
                    .foregroundStyle(CV.subtle)
                    .multilineTextAlignment(.center)
                    .padding(.top, 12)
            }

            // Suggested questions — the web prefixes each with an arrow and
            // renders them full-width, left-aligned, on mobile.
            if activeQuestion == nil {
                VStack(spacing: 6) {
                    ForEach(Self.suggestions, id: \.self) { s in
                        Button { ask(s) } label: {
                            Text("→ \(s)")
                                .font(.system(size: 11, weight: .medium))
                                .foregroundStyle(Color(hex: 0x555555))
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 12).padding(.vertical, 5)
                                .background(CV.card)
                                .clipShape(Capsule())
                                .overlay(Capsule().stroke(Color(hex: 0xD0D0D0), lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.top, 12)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func jagguMark(_ size: CGFloat) -> some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.25).fill(Color(hex: 0xFDE68A))
            Text("🐵").font(.system(size: size * 0.62))
        }
        .frame(width: size, height: size)
    }

    private func ask(_ question: String) {
        guard !question.isEmpty, !isAsking else { return }
        focused = false
        activeQuestion = question
        input = ""
        answer = nil
        errorText = nil
        isAsking = true
        Task {
            defer { isAsking = false }
            do {
                answer = try await JagguAI.ask(question: question, profile: profile)
            } catch {
                errorText = "Jaggu AI is temporarily unavailable. You can still view this professional's full profile below."
            }
        }
    }
}

/// Client for the Corporate View site's `/api/jaggu-ai` function.
enum JagguAI {
    private struct Response: Decodable {
        let success: Bool?
        let answer: String?
        let message: String?
    }

    static func ask(question: String, profile: CVProfile) async throws -> String {
        guard let url = URL(string: "https://corporateview.lokips.com/api/jaggu-ai") else {
            throw URLError(.badURL)
        }
        // Same body the web sends (`buildJagguProfileData`), so the function's
        // prompt sees the shape it expects.
        let payload: [String: Any] = [
            "question": question,
            "profileData": [
                "name": profile.name,
                "currentTitle": profile.role,
                "currentCompany": profile.company,
                "location": profile.location,
                "totalExperience": profile.totalExperienceLabel,
                "openToWork": profile.openToWork,
                "industry": profile.industry,
                "skills": profile.skills,
                "about": profile.summary,
                "experience": profile.experience.map {
                    [
                        "title": $0.role, "company": $0.company,
                        "period": $0.period, "duration": $0.duration,
                        "description": $0.description,
                    ]
                },
                "education": profile.education.map {
                    ["institution": $0.institution, "degree": $0.degree, "years": $0.years]
                },
                "certifications": profile.certifications.map {
                    ["name": $0.name, "issuer": $0.issuer, "year": $0.year]
                },
            ],
        ]

        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: payload)
        req.timeoutInterval = 30

        let (data, response) = try await URLSession.shared.data(for: req)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
        let decoded = try JSONDecoder().decode(Response.self, from: data)
        guard let text = decoded.answer, !text.isEmpty else {
            throw URLError(.cannotParseResponse)
        }
        return text
    }
}

/// QR panel — the web's `showQR` dropdown: "SCAN TO VIEW PROFILE", the code on
/// a grey tile, the person's name and handle, and a share action. The code is
/// generated on-device with CoreImage rather than fetched from
/// api.qrserver.com, so it renders offline and nothing about the profile is
/// sent to a third-party image service.
struct CVQRPanel: View {
    let name: String
    let handle: String
    let url: URL

    var body: some View {
        VStack(spacing: 0) {
            Text("Scan to view profile")
                .font(.system(size: 10, weight: .bold))
                .tracking(1.5)
                .foregroundStyle(CV.faint)
                .textCase(.uppercase)
                .padding(.bottom, 12)

            if let image = Self.qr(from: url.absoluteString) {
                Image(uiImage: image)
                    .interpolation(.none)
                    .resizable()
                    .frame(width: 160, height: 160)
                    .padding(12)
                    .background(Color(hex: 0xF5F5F5))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .padding(.bottom, 12)
            }

            Text(name)
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(CV.ink)
            Text(handle)
                .font(.system(size: 11))
                .foregroundStyle(CV.faint)
                .padding(.bottom, 12)

            ShareLink(item: url) {
                Text("Share Corporate View")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(CV.ink)
                    .clipShape(Capsule())
            }
            .padding(.bottom, 8)

            Text("Add to resume, business card or email signature")
                .font(.system(size: 10))
                .foregroundStyle(CV.ghost)
                .multilineTextAlignment(.center)
                .lineSpacing(2)
        }
        .padding(20)
        .frame(width: 260)
        .background(CV.card)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(CV.cardBorder, lineWidth: 1))
        .shadow(color: .black.opacity(0.14), radius: 24, y: 16)
    }

    private static func qr(from string: String) -> UIImage? {
        guard let filter = CIFilter(name: "CIQRCodeGenerator") else { return nil }
        filter.setValue(Data(string.utf8), forKey: "inputMessage")
        filter.setValue("M", forKey: "inputCorrectionLevel")
        guard let output = filter.outputImage else { return nil }
        let scaled = output.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
        let context = CIContext()
        guard let cg = context.createCGImage(scaled, from: scaled.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}

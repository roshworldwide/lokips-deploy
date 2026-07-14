import SwiftUI

/// Six single-digit boxes for entering a verification code — a native rendering
/// of the web's 6-box OTP input (EmailVerification / PhoneVerification /
/// ForgotPassword). A single hidden field captures typing, paste and OS
/// one-time-code autofill; the boxes display each digit and auto-advance.
/// Calls `onComplete` once all `count` digits are entered.
struct OTPBoxesField: View {
    @Binding var code: String
    var count: Int = 6
    var hasError: Bool = false
    var onComplete: (() -> Void)? = nil

    @FocusState private var focused: Bool

    var body: some View {
        ZStack {
            // The real input — invisible but interactive (captures keyboard,
            // paste, and SMS one-time-code autofill).
            TextField("", text: Binding(
                get: { code },
                set: { newValue in
                    let filtered = String(newValue.filter(\.isNumber).prefix(count))
                    code = filtered
                    if filtered.count == count { onComplete?() }
                }
            ))
            .keyboardType(.numberPad)
            .textContentType(.oneTimeCode)
            .focused($focused)
            .foregroundStyle(.clear)
            .tint(.clear)
            .frame(maxWidth: .infinity, minHeight: 56)
            .opacity(0.02)

            HStack(spacing: 8) {
                ForEach(0..<count, id: \.self) { boxView($0) }
            }
            .allowsHitTesting(false)
        }
        .onAppear { focused = true }
    }

    private func boxView(_ index: Int) -> some View {
        let chars = Array(code)
        let digit = index < chars.count ? String(chars[index]) : ""
        let isCurrent = focused && index == code.count && code.count < count
        let filled = !digit.isEmpty
        let border: Color = hasError ? .lokipsError : (filled || isCurrent ? .lokipsBlue : .lokipsBorder)
        return Text(digit)
            .font(LokipsFont.sans(22, .bold))
            .foregroundStyle(.lokipsInk)
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(Color.lokipsBackground)
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(border, lineWidth: isCurrent ? 2 : 1.5)
            )
    }
}

/// A circular emoji header used by the verification screens (web renders these
/// as a 64px gray circle with an emoji glyph).
struct EmojiCircle: View {
    let emoji: String
    var size: CGFloat = 64
    var body: some View {
        Text(emoji)
            .font(.system(size: size * 0.5))
            .frame(width: size, height: size)
            .background(Color.lokipsHover)
            .clipShape(Circle())
    }
}

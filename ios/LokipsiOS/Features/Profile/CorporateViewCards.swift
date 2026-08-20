import SwiftUI

/// Experience card — the web's grid tile: circular company logo, dominant role,
/// secondary company, hairline, timeline row (calendar · period · duration pill
/// · location), and a "View full details" strip that drills in.
struct CVExperienceCard: View {
    let exp: CVExperience
    let isCurrent: Bool
    let onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top, spacing: 16) {
                    CVCompanyLogo(company: exp.company, size: 68)
                    VStack(alignment: .leading, spacing: 6) {
                        Text(exp.role)
                            .font(.system(size: 16, weight: .black))
                            .foregroundStyle(CV.inkStrong)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        Text(exp.company)
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(CV.subtle)
                    }
                    .padding(.top, 4)
                    Spacer(minLength: 0)
                }
                .padding(.bottom, 20)

                Rectangle().fill(CV.hairline).frame(height: 1).padding(.bottom, 16)

                // Timeline row
                HStack(spacing: 8) {
                    HStack(spacing: 6) {
                        Image(systemName: "calendar")
                            .font(.system(size: 11))
                            .foregroundStyle(Color(hex: 0xC0C0C0))
                        Text(exp.period)
                            .font(.system(size: 11, weight: .medium))
                            .foregroundStyle(CV.subtle)
                    }
                    Spacer(minLength: 8)
                    HStack(spacing: 6) {
                        if !exp.duration.isEmpty {
                            Text(exp.duration)
                                .font(.system(size: 10, weight: .semibold))
                                .foregroundStyle(CV.faint)
                                .padding(.horizontal, 9).padding(.vertical, 3)
                                .background(Color(hex: 0xF5F5F5))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                            if !exp.location.isEmpty {
                                Text("·").font(.system(size: 11)).foregroundStyle(CV.divider)
                            }
                        }
                        if !exp.location.isEmpty {
                            Text(exp.location)
                                .font(.system(size: 11))
                                .foregroundStyle(CV.ghost)
                                .lineLimit(1)
                        }
                    }
                }

                // View full details
                HStack {
                    Text("View full details")
                        .font(.system(size: 11, weight: .semibold))
                        .tracking(0.3)
                        .foregroundStyle(CV.ghost)
                    Spacer()
                    ZStack {
                        Circle().fill(Color(hex: 0xF5F5F5)).frame(width: 26, height: 26)
                        Image(systemName: "arrow.right")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(CV.faint)
                    }
                }
                .padding(.top, 14)
                .overlay(alignment: .top) {
                    Rectangle().fill(Color(hex: 0xF5F5F5)).frame(height: 1)
                }
                .padding(.top, 18)
            }
            .padding(.horizontal, 20).padding(.top, 22).padding(.bottom, 22)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(CV.card)
            .clipShape(RoundedRectangle(cornerRadius: 24))
            .overlay(RoundedRectangle(cornerRadius: 24).stroke(CV.tileBorder, lineWidth: 1.5))
            .overlay(alignment: .topTrailing) {
                if isCurrent {
                    Text("CURRENT")
                        .font(.system(size: 9, weight: .bold))
                        .tracking(0.6)
                        .foregroundStyle(CV.blue)
                        .padding(.horizontal, 10).padding(.vertical, 3)
                        .background(CV.blue.opacity(0.09))
                        .clipShape(Capsule())
                        .overlay(Capsule().stroke(CV.blue.opacity(0.28), lineWidth: 1))
                        .padding(18)
                }
            }
            .shadow(color: .black.opacity(0.06), radius: 6, y: 2)
        }
        .buttonStyle(.plain)
    }
}

struct CVEducationCard: View {
    let item: CVEducation
    var body: some View {
        cvCard {
            HStack(alignment: .top, spacing: 16) {
                CVCompanyLogo(company: item.institution, size: 56)
                VStack(alignment: .leading, spacing: 6) {
                    Text(item.institution)
                        .font(.system(size: 16, weight: .black))
                        .foregroundStyle(CV.inkStrong)
                        .fixedSize(horizontal: false, vertical: true)
                    if !item.degree.isEmpty {
                        Text(item.degree)
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(CV.subtle)
                    }
                    let sub = [item.years, item.location, item.grade.isEmpty ? "" : "Grade: \(item.grade)"]
                        .filter { !$0.isEmpty }.joined(separator: " · ")
                    if !sub.isEmpty {
                        Text(sub).font(.system(size: 11)).foregroundStyle(CV.ghost)
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }
}

struct CVCertificationCard: View {
    let item: CVCertification
    var body: some View {
        cvCard {
            HStack(alignment: .top, spacing: 16) {
                CVCompanyLogo(company: item.issuer, size: 56)
                VStack(alignment: .leading, spacing: 6) {
                    Text(item.name)
                        .font(.system(size: 16, weight: .black))
                        .foregroundStyle(CV.inkStrong)
                        .fixedSize(horizontal: false, vertical: true)
                    let sub = [item.issuer, item.year].filter { !$0.isEmpty }.joined(separator: " · ")
                    if !sub.isEmpty {
                        Text(sub).font(.system(size: 12, weight: .medium)).foregroundStyle(CV.subtle)
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }
}

/// Experience detail — the web's `ExperienceDetailView`: back link, large role
/// heading, company row, then Role & Responsibilities.
struct CVExperienceDetail: View {
    let exp: CVExperience
    let isCurrent: Bool
    let onBack: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: onBack) {
                HStack(spacing: 6) {
                    Image(systemName: "arrow.left").font(.system(size: 12, weight: .semibold))
                    Text("Back to Experience").font(.system(size: 12, weight: .semibold))
                }
                .foregroundStyle(CV.subtle)
            }
            .buttonStyle(.plain)
            .padding(.bottom, 18)

            HStack(alignment: .center, spacing: 16) {
                CVCompanyLogo(company: exp.company, size: 72)
                VStack(alignment: .leading, spacing: 6) {
                    if isCurrent {
                        Text("CURRENT")
                            .font(.system(size: 9, weight: .bold))
                            .tracking(0.6)
                            .foregroundStyle(CV.blue)
                            .padding(.horizontal, 10).padding(.vertical, 3)
                            .background(CV.blue.opacity(0.09))
                            .clipShape(Capsule())
                    }
                    Text(exp.company)
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(CV.subtle)
                }
                Spacer(minLength: 0)
            }
            .padding(.bottom, 16)

            Text(exp.role)
                .font(.system(size: 24, weight: .heavy))
                .foregroundStyle(CV.ink)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.bottom, 12)

            HStack(spacing: 8) {
                Image(systemName: "calendar").font(.system(size: 11)).foregroundStyle(Color(hex: 0xC0C0C0))
                Text(exp.period).font(.system(size: 12)).foregroundStyle(CV.subtle)
                if !exp.duration.isEmpty {
                    Text(exp.duration)
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(CV.faint)
                        .padding(.horizontal, 9).padding(.vertical, 3)
                        .background(Color(hex: 0xF5F5F5))
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                }
            }
            if !exp.location.isEmpty {
                Text(exp.location).font(.system(size: 12)).foregroundStyle(CV.ghost).padding(.top, 6)
            }

            if !exp.description.isEmpty {
                Text("Role & Responsibilities")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(CV.ink)
                    .padding(.top, 24).padding(.bottom, 10)
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(exp.description, id: \.self) { line in
                        HStack(alignment: .top, spacing: 10) {
                            Circle().fill(CV.ghost).frame(width: 5, height: 5).padding(.top, 7)
                            Text(line)
                                .font(.system(size: 14))
                                .foregroundStyle(CV.body)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }

            if !exp.achievements.isEmpty {
                Text("Key Achievements")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(CV.ink)
                    .padding(.top, 24).padding(.bottom, 10)
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(exp.achievements, id: \.self) { line in
                        HStack(alignment: .top, spacing: 10) {
                            Circle().fill(CV.green).frame(width: 5, height: 5).padding(.top, 7)
                            Text(line)
                                .font(.system(size: 14))
                                .foregroundStyle(CV.body)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(CV.card)
        .clipShape(RoundedRectangle(cornerRadius: 24))
        .overlay(RoundedRectangle(cornerRadius: 24).stroke(CV.tileBorder, lineWidth: 1.5))
    }
}

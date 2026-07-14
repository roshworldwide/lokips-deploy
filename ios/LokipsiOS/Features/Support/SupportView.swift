import SwiftUI

/// Help & support hub. Lists the viewer's tickets + two action buttons:
/// File a ticket, Request a callback. Each opens its own sheet.
struct SupportView: View {
    @State private var tickets: [SupportTicket] = []
    @State private var isLoading = false
    @State private var showFile = false
    @State private var showCallback = false

    private let service = SupportService()

    var body: some View {
        List {
            actionsSection
            ticketsSection
        }
        .listStyle(.insetGrouped)
        .navigationTitle("Help & Support")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showFile) {
            NavigationStack {
                FileTicketView { ticket in
                    showFile = false
                    tickets.insert(ticket, at: 0)
                }
            }
        }
        .sheet(isPresented: $showCallback) {
            NavigationStack {
                RequestCallbackView { showCallback = false }
            }
        }
    }

    private var actionsSection: some View {
        Section {
            Button {
                showFile = true
            } label: {
                Label("File a support ticket", systemImage: "questionmark.bubble.fill")
            }
            Button {
                showCallback = true
            } label: {
                Label("Request a callback", systemImage: "phone.fill")
            }
        } footer: {
            Text("Average first response time: under 24 hours on business days.")
        }
    }

    @ViewBuilder
    private var ticketsSection: some View {
        Section("Your tickets") {
            if isLoading && tickets.isEmpty {
                ProgressView()
            } else if tickets.isEmpty {
                Text("No tickets yet.")
                    .foregroundStyle(.lokipsMuted)
                    .font(LokipsFont.sans(13))
            } else {
                ForEach(tickets) { ticket in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(ticket.subject)
                                .font(LokipsFont.sans(14, .semibold))
                                .lineLimit(1)
                            Spacer()
                            statusBadge(ticket.status)
                        }
                        Text(ticket.message)
                            .font(.system(size: 13))
                            .foregroundStyle(.lokipsMuted)
                            .lineLimit(2)
                        Text(RelativeTime.short(fromUnixMs: ticket.createdAt))
                            .font(.system(size: 11))
                            .foregroundStyle(.lokipsMuted)
                    }
                }
            }
        }
    }

    private func statusBadge(_ status: String) -> some View {
        let color: Color = {
            switch status.lowercased() {
            case "open":           return .blue
            case "in_progress",
                 "in-progress":    return .orange
            case "resolved",
                 "closed":         return .green
            default:               return .gray
            }
        }()
        return Text(status.capitalized)
            .font(LokipsFont.sans(10, .bold))
            .padding(.horizontal, 6).padding(.vertical, 2)
            .background(color.opacity(0.15))
            .foregroundStyle(color)
            .clipShape(Capsule())
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }
        tickets = (try? await service.myTickets()) ?? []
    }
}

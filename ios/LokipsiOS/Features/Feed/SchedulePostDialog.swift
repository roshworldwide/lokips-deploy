import SwiftUI

struct ScheduleZone: Identifiable, Hashable {
    let zone: TimeZone
    let label: String
    var id: String { zone.identifier }
}

func scheduleZones(device: TimeZone = .current) -> [ScheduleZone] {
    let majors: [(String, String)] = [
        ("Asia/Kolkata", "India Standard Time"),
        ("UTC", "GMT / UTC"),
        ("America/New_York", "US Eastern"),
        ("America/Chicago", "US Central"),
        ("America/Denver", "US Mountain"),
        ("America/Los_Angeles", "US Pacific"),
        ("Europe/London", "United Kingdom"),
        ("Europe/Paris", "Central European"),
        ("Europe/Helsinki", "Eastern European"),
        ("Asia/Dubai", "Gulf (Dubai)"),
        ("Asia/Singapore", "Singapore"),
        ("Asia/Tokyo", "Japan"),
        ("Asia/Seoul", "Korea"),
        ("Australia/Sydney", "Australia East"),
        ("Pacific/Auckland", "New Zealand"),
    ]
    let deviceLabel = device.localizedName(for: .generic, locale: .current) ?? device.identifier
    let deviceEntry = ScheduleZone(zone: device, label: "\(deviceLabel) (device)")
    let rest = majors.compactMap { (id, label) -> ScheduleZone? in
        guard let zone = TimeZone(identifier: id), zone.identifier != device.identifier else { return nil }
        return ScheduleZone(zone: zone, label: label)
    }
    return [deviceEntry] + rest
}

func formatScheduledAt(_ millis: Int64) -> String {
    let date = Date(timeIntervalSince1970: TimeInterval(millis) / 1000)
    let formatter = DateFormatter()
    formatter.dateStyle = .medium
    formatter.timeStyle = .short
    return formatter.string(from: date)
}

struct SchedulePostDialog: View {
    let initialMillis: Int64?
    var onConfirm: (Int64) -> Void

    @Environment(\.dismiss) private var dismiss

    private let zones = scheduleZones()
    @State private var zone: ScheduleZone
    @State private var wallClock: Date
    @State private var error: String?

    init(initialMillis: Int64?, onConfirm: @escaping (Int64) -> Void) {
        self.initialMillis = initialMillis
        self.onConfirm = onConfirm
        let all = scheduleZones()
        _zone = State(initialValue: all[0])
        if let initialMillis {
            _wallClock = State(initialValue: Date(timeIntervalSince1970: TimeInterval(initialMillis) / 1000))
        } else {
            let inAnHour = Date().addingTimeInterval(3600)
            var comps = Calendar.current.dateComponents([.year, .month, .day, .hour], from: inAnHour)
            comps.minute = 0
            comps.second = 0
            _wallClock = State(initialValue: Calendar.current.date(from: comps) ?? inAnHour)
        }
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 8) {
                    Image(systemName: "calendar")
                        .font(.system(size: 16))
                        .foregroundStyle(.lokipsBlue)
                    DatePicker("", selection: $wallClock, displayedComponents: .date)
                        .labelsHidden()
                        .datePickerStyle(.compact)
                    Spacer()
                }

                HStack(spacing: 8) {
                    Image(systemName: "clock")
                        .font(.system(size: 16))
                        .foregroundStyle(.lokipsBlue)
                    DatePicker("", selection: $wallClock, displayedComponents: .hourAndMinute)
                        .labelsHidden()
                        .datePickerStyle(.compact)
                    Spacer()
                }

                Menu {
                    ForEach(zones) { z in
                        Button(z.label) {
                            zone = z
                            error = nil
                        }
                    }
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "globe")
                            .font(.system(size: 16))
                            .foregroundStyle(.lokipsBlue)
                        Text(zone.label)
                            .font(LokipsFont.sans(15, .medium))
                            .foregroundStyle(.lokipsInk)
                            .lineLimit(1)
                        Spacer()
                        Image(systemName: "chevron.down")
                            .font(.system(size: 12))
                            .foregroundStyle(.lokipsMuted)
                    }
                    .contentShape(Rectangle())
                }
                .padding(.vertical, 8)

                if let error {
                    Text(error)
                        .font(LokipsFont.sans(13))
                        .foregroundStyle(.lokipsError)
                }

                Spacer()
            }
            .padding(16)
            .background(Color.lokipsBackground.ignoresSafeArea())
            .navigationTitle("Schedule post")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(.lokipsMuted)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Schedule") { confirm() }
                        .foregroundStyle(.lokipsBlue)
                        .bold()
                }
            }
        }
        .onChange(of: wallClock) { _, _ in error = nil }
    }

    private func confirm() {
        var deviceCal = Calendar.current
        deviceCal.timeZone = .current
        var comps = deviceCal.dateComponents([.year, .month, .day, .hour, .minute], from: wallClock)
        comps.second = 0
        var targetCal = Calendar.current
        targetCal.timeZone = zone.zone
        guard let instant = targetCal.date(from: comps) else { return }
        let millis = Int64(instant.timeIntervalSince1970 * 1000)
        if millis <= Int64(Date().timeIntervalSince1970 * 1000) {
            error = "Scheduled time must be in the future."
        } else {
            onConfirm(millis)
            dismiss()
        }
    }
}

#Preview {
    SchedulePostDialog(initialMillis: nil, onConfirm: { _ in })
}

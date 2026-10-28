import SwiftUI

/// A6.9's status card: Off, On until a time, or Scheduled.
struct StudyStatusRow: View {
    @Environment(SettingsStore.self) private var store
    @State private var choosing = false

    var body: some View {
        SettingsStaticRow(title: SettingsValues.studySummary(store), subtitle: scheduleLine) {
            if isOn {
                SettingsSmallButton(title: "End now") { Task { await endNow() } }
            } else {
                SettingsSmallButton(title: "Start now") { choosing = true }
            }
        }
        .confirmationDialog("Start study mode", isPresented: $choosing, titleVisibility: .visible) {
            Button("For 1 hour") { Task { await start(hours: 1) } }
            Button("For 2 hours") { Task { await start(hours: 2) } }
            Button("Until I turn it off") { Task { await startIndefinitely() } }
            Button("Cancel", role: .cancel) {}
        }
    }

    /// "Scheduled · Weekdays 09:00–17:00" under the status, when a schedule
    /// is on and isn't what the title is already saying.
    private var scheduleLine: String? {
        guard store.bool("study.schedule_on") else { return nil }
        let summary = StudySchedule.summary(store: store)
        return SettingsValues.studySummary(store) == summary ? nil : "Scheduled · \(summary)"
    }

    private var isOn: Bool {
        let title = SettingsValues.studySummary(store)
        return title == "On" || title.hasPrefix("On until")
    }

    private func start(hours: Int) async {
        let until = Date().addingTimeInterval(TimeInterval(hours) * 3600)
        await store.set("study.manual_until", .string(ISO8601DateFormatter().string(from: until)),
                        from: "page")
    }

    private func startIndefinitely() async {
        await store.set("study.manual_until", .string("forever"), from: "page")
    }

    /// Ending a manual period clears it. Ending one the schedule started
    /// skips only the rest of that period (C1.2).
    private func endNow() async {
        if !store.value("study.manual_until").isNull {
            await store.set("study.manual_until", .null, from: "page")
            return
        }
        if let window = StudySchedule.activeWindow(store: store) {
            await store.set("study.skip_until",
                            .string(ISO8601DateFormatter().string(from: window.end)), from: "page")
        }
    }
}

/// A6.9's schedule: seven day chips, From and To.
struct StudyScheduleRow: View {
    @Environment(SettingsStore.self) private var store

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 8) {
                ForEach(1...7, id: \.self) { day in
                    dayChip(day)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            timeRow("From", key: "study.from", fallback: "09:00")
            timeRow("To", key: "study.to", fallback: "17:00")

            if crossesMidnight {
                Text("Ends \(SettingsFormat.clockLabel(store.string("study.to") ?? "17:00")) the next day.")
                    .font(.system(size: 13))
                    .foregroundStyle(SettingsTheme.textSecondary)
            }
        }
        .padding(.horizontal, SettingsTheme.sideInset)
        .padding(.vertical, 14)
    }

    private var picked: [Int] { StudySchedule.days(store: store) }

    private var crossesMidnight: Bool {
        guard let from = SettingsFormat.clockDate(store.string("study.from") ?? "09:00"),
              let to = SettingsFormat.clockDate(store.string("study.to") ?? "17:00") else { return false }
        return to <= from
    }

    private func dayChip(_ day: Int) -> some View {
        let on = picked.contains(day)
        return Button { Task { await toggle(day) } } label: {
            Text(StudySchedule.dayInitials[day - 1])
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(on ? .white : SettingsTheme.textPrimary)
                .frame(width: 36, height: 36)
                .background(on ? SettingsTheme.accent : SettingsTheme.pageBackground)
                .clipShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(StudySchedule.dayNames[day - 1])
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func timeRow(_ title: String, key: String, fallback: String) -> some View {
        let binding = Binding<Date>(
            get: { SettingsFormat.clockDate(store.string(key) ?? fallback) ?? Date() },
            set: { new in Task { await store.set(key, .string(SettingsFormat.clock(new)), from: "page") } }
        )
        return DatePicker(title, selection: binding, displayedComponents: .hourAndMinute)
            .font(.system(size: 17))
            .foregroundStyle(SettingsTheme.textPrimary)
            .tint(SettingsTheme.accent)
    }

    /// At least one day stays picked (A6.9).
    private func toggle(_ day: Int) async {
        var days = Set(picked)
        if days.contains(day) {
            guard days.count > 1 else { return }
            days.remove(day)
        } else {
            days.insert(day)
        }
        await store.set("study.days", .array(days.sorted().map { .number(Double($0)) }), from: "page")
    }
}

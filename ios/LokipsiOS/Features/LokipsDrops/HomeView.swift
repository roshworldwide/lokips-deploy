import SwiftUI

struct HomeView: View {
    @Bindable var store: DropsStore
    var openUpload: () -> Void
    var openCreate: () -> Void
    var openPick: () -> Void
    var open: (DropRoute) -> Void
    @State private var more = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 14) {
                        if let latest = store.mine.last {
                            cell("Your drop") { open(.mine) } content: {
                                DropRing(unseen: store.mineUnseen) { DropThumb(url: latest.mediaURL) }
                            }
                        } else {
                            cell("Your drop", action: openUpload) {
                                Image(systemName: "plus")
                                    .font(.system(size: 22, weight: .semibold))
                                    .foregroundStyle(DropTheme.blue)
                                    .frame(width: DropTheme.ring, height: DropTheme.ring)
                                    .overlay(Circle().strokeBorder(DropTheme.blue, lineWidth: 3))
                            }
                        }
                        ForEach(store.mineEvents) { event in
                            cell(event.name) { open(.event(event.id)) } content: {
                                DropRing(unseen: event.unseen) { DropThumb(url: event.coverURL) }
                            }
                        }
                        if !store.mine.isEmpty {
                            cell("+ Drop", action: openUpload) {
                                Image(systemName: "plus")
                                    .font(.system(size: 22, weight: .semibold))
                                    .foregroundStyle(DropTheme.blue)
                                    .frame(width: DropTheme.ring, height: DropTheme.ring)
                                    .background(Circle().fill(DropTheme.paper))
                                    .overlay(Circle().strokeBorder(DropTheme.blue, lineWidth: 3))
                            }
                        }
                        newEvent
                        dropIn
                    }
                    .padding(.horizontal, 16)
                    // A ScrollView clips to its bounds and this row is the first
                    // thing in the page, so anything a cell draws outside its own
                    // frame — a DropRing's shadow — lands on the clip line and the
                    // circles read as shaved off at the top. The circles' outlines
                    // are strokeBorder for the same reason: a centred stroke sits
                    // half outside the frame it is drawn in.
                    .padding(.vertical, 6)
                }
                Text("drop your moments")
                    .font(.subheadline)
                    .foregroundStyle(DropTheme.muted)
                    .padding(.horizontal, 16)
                    .padding(.top, 12)
                if let notice = store.notice {
                    Text(notice)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(DropTheme.blue)
                        .padding(.horizontal, 16)
                        .padding(.top, 4)
                }
                peopleGrid.padding(.top, 32)
                if !store.otherEvents.isEmpty {
                    Text("EVENT DROPS")
                        .font(.system(size: 12, weight: .semibold))
                        .tracking(1.6)
                        .foregroundStyle(DropTheme.muted)
                        .padding(.horizontal, 16)
                        .padding(.top, 32)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 4), spacing: 18) {
                        ForEach(store.otherEvents) { event in
                            VStack(spacing: 2) {
                                cell(event.name) { open(.event(event.id)) } content: {
                                    DropRing(unseen: event.unseen) { DropThumb(url: event.coverURL) }
                                }
                                Text(event.dropCountLabel).font(.system(size: 10)).foregroundStyle(DropTheme.muted)
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 12)
                }
            }
            .padding(.bottom, 24)
        }
        .background(DropTheme.paper)
    }

    private var peopleGrid: some View {
        let all = store.orderedPeople
        let shown = more ? all : Array(all.prefix(DropRules.peoplePage))
        return VStack(spacing: 16) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 4), spacing: 18) {
                ForEach(shown) { person in
                    cell(person.name, isVerified: person.isVerified) { open(.person(person.id)) } content: {
                        DropRing(unseen: person.unseen) { DropThumb(url: person.avatarURL) }
                    }
                }
            }
            if all.count > DropRules.peoplePage {
                Button { more.toggle() } label: {
                    HStack(spacing: 4) {
                        Text(more ? "Less" : "More")
                        Image(systemName: "chevron.down").rotationEffect(.degrees(more ? 180 : 0))
                    }
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(DropTheme.ink)
                    .padding(.horizontal, 16)
                    .frame(height: 36)
                    .background(DropTheme.wash, in: Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 16)
    }

    private var newEvent: some View {
        cell("New event", action: openCreate) {
            ZStack {
                Circle().fill(DropTheme.paper)
                Circle().strokeBorder(DropTheme.ink, lineWidth: 3)
                Text("New\nevent!")
                    .font(DropTheme.caveat(16.8))
                    .multilineTextAlignment(.center)
                    .lineSpacing(-2)
                    .rotationEffect(.degrees(-7))
                    .offset(y: -7)
                Image(systemName: "plus")
                    .font(.system(size: 16, weight: .bold))
                    .offset(y: 18)
            }
            .frame(width: DropTheme.ring, height: DropTheme.ring)
            .foregroundStyle(DropTheme.ink)
        }
    }

    private var dropIn: some View {
        cell("Drop in event", action: openPick) {
            ZStack {
                Circle().fill(DropTheme.ink)
                Image(systemName: "party.popper.fill").font(.system(size: 20)).foregroundStyle(DropTheme.paper)
                Image(systemName: "plus")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(DropTheme.paper)
                    .padding(3)
                    .background(Circle().fill(DropTheme.blue))
                    .offset(x: 16, y: 16)
            }
            .frame(width: DropTheme.ring, height: DropTheme.ring)
        }
    }

    private func cell<Content: View>(_ title: String, isVerified: Bool = false,
                                     action: @escaping () -> Void,
                                     @ViewBuilder content: () -> Content) -> some View {
        Button(action: action) {
            VStack(spacing: 6) {
                content()
                RingLabel(text: title, isVerified: isVerified)
            }
        }
        .buttonStyle(.plain)
    }
}

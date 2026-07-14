import SwiftUI

/// Tap-to-open country picker. Shows the current flag + dial code; tap opens
/// a sheet with a searchable list.
struct CountryCodePickerButton: View {
    @Binding var country: PhoneCountry
    @State private var isPresented = false

    var body: some View {
        Button {
            isPresented = true
        } label: {
            HStack(spacing: 6) {
                Text(country.flag).font(.title3)
                Text(country.dialCode)
                    .font(.system(size: 15, weight: .semibold))
                Image(systemName: "chevron.down")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 14)
            .background(Color(.systemGray6))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color(.separator), lineWidth: 1)
            )
        }
        .foregroundStyle(Color(.label))
        .sheet(isPresented: $isPresented) {
            CountryCodeListView(selected: $country, dismiss: { isPresented = false })
        }
    }
}

struct CountryCodeListView: View {
    @Binding var selected: PhoneCountry
    var dismiss: () -> Void

    @State private var query: String = ""

    private var filtered: [PhoneCountry] {
        if query.trimmingCharacters(in: .whitespaces).isEmpty {
            return PhoneCountry.all
        }
        let q = query.lowercased()
        return PhoneCountry.all.filter {
            $0.name.lowercased().contains(q) || $0.dialCode.contains(q) || $0.code.lowercased().contains(q)
        }
    }

    var body: some View {
        NavigationStack {
            List {
                ForEach(filtered) { country in
                    Button {
                        selected = country
                        dismiss()
                    } label: {
                        HStack {
                            Text(country.flag).font(.title3)
                            Text(country.name).foregroundStyle(Color(.label))
                            Spacer()
                            Text(country.dialCode)
                                .foregroundStyle(.secondary)
                                .font(.system(size: 15, weight: .medium))
                            if selected.id == country.id {
                                Image(systemName: "checkmark")
                                    .font(.system(size: 14, weight: .bold))
                            }
                        }
                    }
                }
            }
            .listStyle(.plain)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always))
            .navigationTitle("Country")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done", action: dismiss)
                }
            }
        }
    }
}

#Preview {
    @Previewable @State var country = PhoneCountry.india
    return CountryCodePickerButton(country: $country)
        .padding()
}

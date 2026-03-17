import SwiftUI

struct WatchContentView: View {
    @StateObject private var viewModel = WatchViewModel.shared

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                nextLessonCard

                Text("Assignments")
                    .font(.headline)

                if viewModel.assignments.isEmpty {
                    Text("Please login on iPhone")
                        .font(.footnote)
                        .foregroundColor(.secondary)
                        .padding(.top, 2)
                } else {
                    ForEach(viewModel.assignments) { assignment in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(assignment.title)
                                .font(.subheadline)
                                .fontWeight(.semibold)
                                .lineLimit(2)

                            Text(dueDateLabel(for: assignment.dueDate))
                                .font(.caption2)
                                .foregroundColor(.secondary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(8)
                        .background(Color.gray.opacity(0.15))
                        .cornerRadius(8)
                    }
                }
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 6)
        }
    }

    private var nextLessonCard: some View {
        Group {
            if let lesson = viewModel.nextLesson {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Next Lesson")
                        .font(.caption)
                        .foregroundColor(.secondary)

                    Text(lesson.title)
                        .font(.headline)
                        .lineLimit(2)

                    if let start = lesson.start {
                        Text(shortDate(start))
                            .font(.caption2)
                            .foregroundColor(.secondary)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(10)
                .background(Color.blue.opacity(0.18))
                .cornerRadius(10)
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Next Lesson")
                        .font(.caption)
                        .foregroundColor(.secondary)

                    Text("No lesson data yet")
                        .font(.footnote)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(10)
                .background(Color.gray.opacity(0.15))
                .cornerRadius(10)
            }
        }
    }

    private func shortDate(_ isoString: String) -> String {
        guard let date = ISO8601DateFormatter().date(from: isoString) else {
            return isoString
        }

        let formatter = DateFormatter()
        formatter.dateStyle = .short
        formatter.timeStyle = .short
        return formatter.string(from: date)
    }

    private func dueDateLabel(for dueDate: String?) -> String {
        guard let dueDate else { return "No due date" }
        return "Due \(shortDate(dueDate))"
    }
}

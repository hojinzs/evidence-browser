# Check runs can finish out of order. Use the newest run ID even while queued.
map(select(.isRequired))
| group_by(if .name then ["check", .checkSuite.app.id, .name] else ["status", .context] end)
| map(max_by(.databaseId // .createdAt))

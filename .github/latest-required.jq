# Check runs can finish out of order. Use the newest run ID even while queued.
map(select(.isRequired)
  | if .name and (.databaseId | type) != "number" then
      error("required check \(.name) needs a numeric databaseId")
    elif .name and .checkSuite.app.id == null then
      error("required check \(.name) needs an app ID")
    else . end)
| group_by(if .name then ["check", .checkSuite.app.id, .name] else ["status", .context] end)
| map(max_by(if .name then .databaseId else .createdAt end))
